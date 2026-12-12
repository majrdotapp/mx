import http from 'node:http'
import type { AddressInfo } from 'node:net'

import { describe, it, expect, vi } from 'vitest'

import {
  signBody,
  verifySignature,
  sendCallback,
  isPermanentRejection,
  CallbackBlockedError,
  CallbackRejectedError,
  defaultTransport,
  type CallbackTransport,
} from '../src/callback'
import type { CallbackPayload } from '../src/contract'
import type { LookupAllFn } from '../src/egressGuard'

const secret = 'test-secret'

const payload: CallbackPayload = {
  jobId: 'abc-123',
  caller: 'majr',
  status: 'SUCCEEDED',
  error: null,
  manifest: {
    type: 'image',
    primary: { path: 'abc-123/image.webp', aspectRatio: 1.5 },
  },
}

// A public address so the SSRF guard admits the URL; delivery goes through the injected transport,
// never a real socket.
const publicLookup: LookupAllFn = async () => [{ address: '93.184.216.34', family: 4 }]
// A private address — the guard must refuse this before any delivery.
const privateLookup: LookupAllFn = async () => [{ address: '10.0.0.5', family: 4 }]

describe('signatures', () => {
  it('round-trips a signed body', () => {
    const body = JSON.stringify(payload)
    const sig = signBody(body, secret)
    expect(sig.startsWith('sha256=')).toBe(true)
    expect(verifySignature(body, sig, secret)).toBe(true)
  })

  it('rejects a tampered body', () => {
    const sig = signBody(JSON.stringify(payload), secret)
    expect(verifySignature(JSON.stringify({ ...payload, jobId: 'x' }), sig, secret)).toBe(
      false
    )
  })

  it('rejects a wrong secret and a missing signature', () => {
    const body = JSON.stringify(payload)
    expect(verifySignature(body, signBody(body, secret), 'other')).toBe(false)
    expect(verifySignature(body, undefined, secret)).toBe(false)
  })
})

describe('sendCallback', () => {
  it('delivers once on 200 with a signed body, pinned to the vetted address', async () => {
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 200 }))

    await sendCallback('https://caller.test/cb', payload, {
      lookupAll: publicLookup,
      transport,
    })

    expect(transport).toHaveBeenCalledTimes(1)
    const arg = transport.mock.calls[0][0]
    expect(arg.url).toBe('https://caller.test/cb')
    expect(arg.host).toBe('caller.test')
    expect(arg.addresses).toEqual([{ address: '93.184.216.34', family: 4 }])
    expect(arg.body).toBe(JSON.stringify(payload))
    expect(arg.signature.startsWith('sha256=')).toBe(true)
  })

  it('does not retry on a permanent rejection (400)', async () => {
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 400 }))

    await expect(
      sendCallback('https://caller.test/cb', payload, { lookupAll: publicLookup, transport })
    ).rejects.toBeInstanceOf(CallbackRejectedError)
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('retries a 401 (auth/secret mismatch) and can self-heal', async () => {
    vi.useFakeTimers()
    const transport = vi
      .fn<CallbackTransport>()
      .mockResolvedValueOnce({ status: 401 })
      .mockResolvedValueOnce({ status: 200 })

    const p = sendCallback('https://caller.test/cb', payload, {
      lookupAll: publicLookup,
      transport,
    })
    await vi.advanceTimersByTimeAsync(1000) // first backoff
    await p

    expect(transport).toHaveBeenCalledTimes(2) // 401 was retried, then succeeded
    vi.useRealTimers()
  })

  it('does NOT follow a 3xx — a redirect is retried in place, never walked to a new host', async () => {
    vi.useFakeTimers()
    // The transport always returns 302 (node http(s) surfaces the 3xx rather than following it).
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 302 }))

    const p = sendCallback('https://caller.test/cb', payload, {
      lookupAll: publicLookup,
      transport,
    }).catch((e) => e)
    await vi.runAllTimersAsync()
    const err = await p

    // A 3xx is neither success nor a permanent rejection — it exhausts retries and fails.
    expect(err).toBeInstanceOf(Error)
    expect(err).not.toBeInstanceOf(CallbackRejectedError)
    expect((err as Error).message).toMatch(/HTTP 302/)
    expect(transport.mock.calls.length).toBeGreaterThan(1) // retried, same URL each time
    vi.useRealTimers()
  })
})

describe('sendCallback SSRF guard', () => {
  it('refuses a URL that resolves to a private address — no delivery', async () => {
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 200 }))

    await expect(
      sendCallback('https://internal.test/cb', payload, { lookupAll: privateLookup, transport })
    ).rejects.toBeInstanceOf(CallbackBlockedError)
    expect(transport).not.toHaveBeenCalled()
  })

  it('refuses a link-local (cloud-metadata) target — no delivery', async () => {
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 200 }))
    const metadataLookup: LookupAllFn = async () => [{ address: '169.254.169.254', family: 4 }]

    await expect(
      sendCallback('http://metadata.test/latest/meta-data/', payload, {
        lookupAll: metadataLookup,
        transport,
      })
    ).rejects.toBeInstanceOf(CallbackBlockedError)
    expect(transport).not.toHaveBeenCalled()
  })

  it('refuses a non-http(s) scheme and a malformed URL — no delivery', async () => {
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 200 }))

    await expect(
      sendCallback('ftp://caller.test/cb', payload, { lookupAll: publicLookup, transport })
    ).rejects.toBeInstanceOf(CallbackBlockedError)
    await expect(
      sendCallback('not a url', payload, { lookupAll: publicLookup, transport })
    ).rejects.toBeInstanceOf(CallbackBlockedError)
    expect(transport).not.toHaveBeenCalled()
  })

  it('a transient/indeterminate DNS failure is RETRYABLE, not a permanent block — never delivered', async () => {
    vi.useFakeTimers()
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 200 }))
    // A resolver blip (EAI_AGAIN / timeout) surfaces as a thrown lookup → non-definitive verdict.
    const flakyLookup = vi.fn<LookupAllFn>(async () => {
      throw Object.assign(new Error('getaddrinfo EAI_AGAIN'), { code: 'EAI_AGAIN' })
    })

    const p = sendCallback('https://caller.test/cb', payload, {
      lookupAll: flakyLookup,
      transport,
    }).catch((e) => e)
    await vi.runAllTimersAsync()
    const err = await p

    expect(err).toBeInstanceOf(Error)
    expect(err).not.toBeInstanceOf(CallbackBlockedError) // NOT permanently dropped
    expect(transport).not.toHaveBeenCalled() // never delivered during an indeterminate resolution
    expect(flakyLookup.mock.calls.length).toBeGreaterThan(1) // retried across attempts
    vi.useRealTimers()
  })

  it('a DEFINITIVE blocked verdict stays permanent (CallbackBlockedError), even with retries left', async () => {
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 200 }))
    const blockedLookup = vi.fn(privateLookup)

    await expect(
      sendCallback('https://internal.test/cb', payload, { lookupAll: blockedLookup, transport })
    ).rejects.toBeInstanceOf(CallbackBlockedError)
    expect(transport).not.toHaveBeenCalled()
    expect(blockedLookup).toHaveBeenCalledTimes(1) // thrown on the first attempt, no retry
  })

  it('a public bracketed IPv6 literal validates and reaches the transport with the bare host', async () => {
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 200 }))
    // resolveCallbackTarget strips the brackets before lookup; the literal resolves to itself.
    const v6Lookup: LookupAllFn = async (h) => [{ address: h, family: 6 }]

    await sendCallback('https://[2606:4700:4700::1111]/cb', payload, {
      lookupAll: v6Lookup,
      transport,
    })

    expect(transport).toHaveBeenCalledTimes(1)
    const arg = transport.mock.calls[0][0]
    expect(arg.host).toBe('2606:4700:4700::1111') // bare literal for the pinned lookup
    expect(arg.url).toBe('https://[2606:4700:4700::1111]/cb') // original bracketed authority preserved
    expect(arg.addresses).toEqual([{ address: '2606:4700:4700::1111', family: 6 }])
  })

  it('a private bracketed IPv6 literal is blocked — no delivery', async () => {
    const transport = vi.fn<CallbackTransport>(async () => ({ status: 200 }))
    const v6Lookup: LookupAllFn = async (h) => [{ address: h, family: 6 }]

    await expect(
      sendCallback('https://[fd00::1]/cb', payload, { lookupAll: v6Lookup, transport })
    ).rejects.toBeInstanceOf(CallbackBlockedError)
    expect(transport).not.toHaveBeenCalled()
  })
})

// Real-socket coverage of the absolute end-to-end deadline in the shipped transport. Uses a loopback
// server (the transport does NOT guard — sendCallback does — so pinning to 127.0.0.1 is fine here).
describe('defaultTransport — absolute deadline', () => {
  const loopback = (port: number) => ({
    url: `http://127.0.0.1:${port}/`,
    host: '127.0.0.1',
    addresses: [{ address: '127.0.0.1', family: 4 }],
    body: '{}',
    signature: 'sha256=x',
    timeoutMs: 150,
  })
  const listen = (server: http.Server): Promise<number> =>
    new Promise((r) => server.listen(0, '127.0.0.1', () => r((server.address() as AddressInfo).port)))

  it('terminates a request whose endpoint accepts but never responds', async () => {
    const server = http.createServer(() => {
      /* accept the connection, never write a response */
    })
    const port = await listen(server)
    try {
      const start = Date.now()
      await expect(defaultTransport(loopback(port))).rejects.toThrow(/deadline/)
      expect(Date.now() - start).toBeLessThan(2000) // bounded by the deadline, not an OS timeout
    } finally {
      server.close()
    }
  })

  it('terminates a response that trickles bytes forever (an inactivity timer would never fire)', async () => {
    let ticker: ReturnType<typeof setInterval> | undefined
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json', 'transfer-encoding': 'chunked' })
      ticker = setInterval(() => res.write('x'), 20) // continuous activity, never .end()
      res.on('close', () => ticker && clearInterval(ticker))
    })
    const port = await listen(server)
    try {
      const start = Date.now()
      await expect(defaultTransport(loopback(port))).rejects.toThrow(/deadline/)
      expect(Date.now() - start).toBeLessThan(2000)
    } finally {
      if (ticker) clearInterval(ticker)
      server.close()
    }
  })

  it('settles exactly once and clears the deadline timer on success', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200)
      res.end('ok')
    })
    const port = await listen(server)
    const setSpy = vi.spyOn(globalThis, 'setTimeout')
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
    let resolves = 0
    let rejects = 0
    try {
      const args = { ...loopback(port), timeoutMs: 5_000 } // sentinel delay to identify the deadline timer
      await defaultTransport(args).then(
        () => {
          resolves++
        },
        () => {
          rejects++
        }
      )
      await new Promise((r) => setTimeout(r, 60)) // give any stray timer/callback a chance to misfire
      expect(resolves).toBe(1)
      expect(rejects).toBe(0)
      // The 5000ms absolute-deadline timer was cleared on success (not leaked).
      const idx = setSpy.mock.calls.findIndex((c) => c[1] === 5_000)
      expect(idx).toBeGreaterThanOrEqual(0)
      expect(clearSpy).toHaveBeenCalledWith(setSpy.mock.results[idx].value)
    } finally {
      setSpy.mockRestore()
      clearSpy.mockRestore()
      server.close()
    }
  })
})

describe('isPermanentRejection', () => {
  it('treats only genuine payload-rejection codes as permanent', () => {
    for (const s of [400, 422]) expect(isPermanentRejection(s)).toBe(true)
    // auth + transient + missing-route + redirects must be retryable (they self-heal / are not
    // proof the payload is bad; a 3xx is never followed).
    for (const s of [301, 302, 307, 308, 401, 403, 404, 408, 409, 410, 429, 500, 502, 503]) {
      expect(isPermanentRejection(s)).toBe(false)
    }
  })
})
