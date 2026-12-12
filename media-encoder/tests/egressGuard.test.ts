import { describe, it, expect, vi } from 'vitest'

import {
  isBlockedIp,
  pinnedLookup,
  resolveCallbackTarget,
  type LookupAllFn,
  type ResolvedAddress,
} from '../src/egressGuard'

describe('isBlockedIp', () => {
  it('blocks the IPv4 SSRF-relevant ranges', () => {
    const blocked = [
      '0.0.0.0',
      '10.0.0.1',
      '10.255.255.255',
      '100.64.0.1', // CGNAT
      '127.0.0.1', // loopback
      '169.254.169.254', // cloud metadata
      '172.16.0.1',
      '172.31.255.255',
      '192.0.0.1',
      '192.0.2.5', // TEST-NET-1
      '192.88.99.1', // 6to4 relay anycast
      '192.168.1.1',
      '198.18.0.1', // benchmarking
      '198.51.100.4', // TEST-NET-2
      '203.0.113.9', // TEST-NET-3
      '224.0.0.1', // multicast
      '240.0.0.1', // reserved
      '255.255.255.255', // broadcast
    ]
    for (const ip of blocked) expect(isBlockedIp(ip), ip).toBe(true)
  })

  it('allows public IPv4 addresses', () => {
    for (const ip of ['1.1.1.1', '8.8.8.8', '93.184.216.34', '172.15.255.255', '172.32.0.1', '100.63.255.255', '100.128.0.1']) {
      expect(isBlockedIp(ip), ip).toBe(false)
    }
  })

  it('blocks the IPv6 SSRF-relevant ranges (default-deny outside global unicast + carve-outs)', () => {
    const blocked = [
      '::', // unspecified
      '::1', // loopback
      'fc00::1', // ULA (Fly 6PN / .internal)
      'fd12:3456::1', // ULA
      'fe80::1', // link-local
      'ff02::1', // multicast
      '::ffff:10.0.0.1', // IPv4-mapped private
      '::ffff:169.254.169.254', // IPv4-mapped metadata
      '::ffff:8.8.8.8', // IPv4-mapped PUBLIC — still fail-closed (kernel dials the embedded v4)
      '64:ff9b::a00:1', // NAT64 embedding 10.0.0.1
      '64:ff9b:1::1', // NAT64 local-use
      '2002:0a00:0001::1', // 6to4 embedding 10.0.0.1
      '2001:0:0:0:0:0:0:1', // Teredo (2001::/32)
      '2001:db8::1', // documentation
      '2001:10::1', // ORCHID (deprecated)
      '2001:20::1', // ORCHIDv2
      '100::1', // discard
      '5f00::1', // SRv6 (RFC 9602) — outside 2000::/3, denied by default
    ]
    for (const ip of blocked) expect(isBlockedIp(ip), ip).toBe(true)
  })

  it('blocks the reserved prefixes inside global unicast the denylist missed', () => {
    // 2001:2::/48 (benchmarking) and 3fff::/20 (documentation) sit inside 2000::/3; the whole IETF
    // Protocol Assignments block 2001::/23 (incl. LISP EID 2001:5::/32 and 2001:100::/40) is reserved
    // and must fail closed rather than be admitted as global.
    for (const ip of [
      '2001:2::1', // benchmarking (RFC 5180)
      '2001:2:0:ffff::1',
      '3fff::1', // documentation (RFC 9637)
      '3fff:0fff:ffff:ffff::1',
      '2001:5::1', // LISP EID space
      '2001:100::1', // within IETF Protocol Assignments
      '2001:1::1', // Port Control Protocol anycast
      '2001:4:112::1', // AS112-v6
      '2001:1ff:ffff::1', // last address of 2001::/23
    ]) {
      expect(isBlockedIp(ip), ip).toBe(true)
    }
  })

  it('allows representative globally routable IPv6 addresses', () => {
    for (const ip of [
      '2606:2800:220:1:248:1893:25c8:1946', // example.com
      '2606:4700:4700::1111', // Cloudflare DNS
      '2620:fe::fe', // Quad9
      '2400:cb00:2048:1::c629:d7a2', // APNIC space
      '2a00:1450:4009:81f::200e', // RIPE space (Google EU)
      '2607:f8b0:4004:c07::65', // ARIN space (Google US)
      '2800:3f0:4000::1', // LACNIC space
      '2001:4860:4860::8888', // Google (2001:4860::/32) — global 2001:xxxx, NOT in 2001::/23
      '2001:200::1', // APNIC 2001:200::/23 — the first global allocation just past 2001::/23
    ]) {
      expect(isBlockedIp(ip), ip).toBe(false)
    }
  })

  it('blocks anything that does not parse as an IP (fail closed)', () => {
    for (const s of ['', 'not-an-ip', '999.1.1.1', '10.0.0', 'localhost', '::gggg']) {
      expect(isBlockedIp(s), s).toBe(true)
    }
  })
})

describe('resolveCallbackTarget', () => {
  const publicLookup: LookupAllFn = async () => [{ address: '93.184.216.34', family: 4 }]

  it('accepts an http(s) URL that resolves entirely to public addresses', async () => {
    const r = await resolveCallbackTarget('https://caller.example/cb', publicLookup)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.host).toBe('caller.example')
      expect(r.addresses).toEqual([{ address: '93.184.216.34', family: 4 }])
    }
  })

  it('rejects a disallowed scheme (definitive)', async () => {
    const r = await resolveCallbackTarget('ftp://caller.example/cb', publicLookup)
    expect(r).toMatchObject({ ok: false, definitive: true })
  })

  it('rejects a malformed URL (definitive)', async () => {
    const r = await resolveCallbackTarget('http://', publicLookup)
    expect(r).toMatchObject({ ok: false, definitive: true })
  })

  it('rejects when ANY resolved address is private, even alongside a public one (definitive)', async () => {
    const mixed: LookupAllFn = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 }, // a DNS-pinning attempt: one public + one internal
    ]
    const r = await resolveCallbackTarget('https://rebind.example/cb', mixed)
    expect(r).toMatchObject({ ok: false, definitive: true })
    if (!r.ok) expect(r.reason).toMatch(/10\.0\.0\.5/)
  })

  it('accepts a private address only when allowPrivate is set (local stack)', async () => {
    const hostGateway: LookupAllFn = async () => [{ address: '192.168.65.254', family: 4 }]
    const refused = await resolveCallbackTarget('http://host.docker.internal:3001/cb', hostGateway)
    expect(refused).toMatchObject({ ok: false, definitive: true })
    const allowed = await resolveCallbackTarget('http://host.docker.internal:3001/cb', hostGateway, true)
    expect(allowed).toMatchObject({ ok: true, host: 'host.docker.internal' })
    const badScheme = await resolveCallbackTarget('ftp://host.docker.internal/cb', hostGateway, true)
    expect(badScheme).toMatchObject({ ok: false, definitive: true })
  })

  it('treats a DNS failure as non-definitive (fail-open at enqueue, closed at delivery)', async () => {
    const failing: LookupAllFn = async () => {
      throw new Error('ENOTFOUND')
    }
    const r = await resolveCallbackTarget('https://gone.example/cb', failing)
    expect(r).toMatchObject({ ok: false, definitive: false })
  })

  it('rejects when the host resolves to no addresses (definitive)', async () => {
    const none: LookupAllFn = async () => []
    const r = await resolveCallbackTarget('https://empty.example/cb', none)
    expect(r).toMatchObject({ ok: false, definitive: true })
  })

  // Bracketed IPv6 literals: URL.hostname keeps the brackets, but dns.lookup + the classifier need
  // the bare literal. These use the REAL resolver (a literal resolves to itself, no network).
  it('accepts a public bracketed IPv6 literal, returning the bare host', async () => {
    const r = await resolveCallbackTarget('https://[2606:4700:4700::1111]/hook')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.host).toBe('2606:4700:4700::1111') // brackets stripped
      expect(r.addresses).toEqual([{ address: '2606:4700:4700::1111', family: 6 }])
    }
  })

  it('blocks a private/loopback bracketed IPv6 literal as DEFINITIVE (not a DNS miss)', async () => {
    for (const url of ['http://[fd00::1]/hook', 'http://[::1]/hook', 'http://[fe80::1]/hook']) {
      const r = await resolveCallbackTarget(url)
      // Before the bracket fix this failed OPEN (dns ENOTFOUND on "[fd00::1]" → non-definitive).
      expect(r, url).toMatchObject({ ok: false, definitive: true })
    }
  })
})

describe('pinnedLookup', () => {
  const addrs: ResolvedAddress[] = [
    { address: '93.184.216.34', family: 4 },
    { address: '2606:2800::1', family: 6 },
  ]

  it('returns the vetted address for the expected host (single-address net/tls form)', () => {
    const lookup = pinnedLookup('caller.test', addrs)
    const cb = vi.fn()
    // net/tls invoke lookup(host, dnsopts, cb) with no `all`.
    ;(lookup as unknown as (h: string, o: unknown, c: unknown) => void)('caller.test', {}, cb)
    expect(cb).toHaveBeenCalledWith(null, '93.184.216.34', 4)
  })

  it('honors an explicit family filter', () => {
    const lookup = pinnedLookup('caller.test', addrs)
    const cb = vi.fn()
    ;(lookup as unknown as (h: string, o: unknown, c: unknown) => void)('caller.test', { family: 6 }, cb)
    expect(cb).toHaveBeenCalledWith(null, '2606:2800::1', 6)
  })

  it('supports the all:true form', () => {
    const lookup = pinnedLookup('caller.test', addrs)
    const cb = vi.fn()
    ;(lookup as unknown as (h: string, o: unknown, c: unknown) => void)('caller.test', { all: true }, cb)
    expect(cb).toHaveBeenCalledWith(null, [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800::1', family: 6 },
    ])
  })

  it('refuses any host other than the vetted one (never re-resolves)', () => {
    const lookup = pinnedLookup('caller.test', addrs)
    const cb = vi.fn()
    ;(lookup as unknown as (h: string, o: unknown, c: unknown) => void)('evil.internal', {}, cb)
    expect(cb).toHaveBeenCalledTimes(1)
    const err = cb.mock.calls[0][0]
    expect(err).toBeInstanceOf(Error)
    expect(cb.mock.calls[0][1]).toBeUndefined() // no address handed back
  })
})
