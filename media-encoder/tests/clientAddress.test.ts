/**
 * Client address resolution (src/clientAddress.ts) — the key a per-IP limiter will bucket on.
 *
 * These pin SECURITY properties, not happy paths. Two traps are one edit away at all times:
 *   - X-Forwarded-For is append-only at Fly's proxy, so its leftmost entry is attacker-supplied.
 *   - Fly-Client-IP is only overwritten on the PROXIED path; a 6PN caller sets it freely.
 * Getting either wrong inverts a rate limiter — the attacker rotates a value for unlimited
 * requests while a forged address absorbs the refusals — so the spoofing cases are the point.
 */

import Fastify from 'fastify'
import { describe, it, expect } from 'vitest'

import { clientAddress } from '../src/clientAddress'
import type { FastifyRequest } from 'fastify'

/** Minimal stand-in: clientAddress only ever reads `headers` and `socket.remoteAddress`. */
const req = (
  headers: Record<string, string | string[] | undefined>,
  remoteAddress?: string
): FastifyRequest => ({ headers, socket: { remoteAddress } }) as unknown as FastifyRequest

const CLIENT = '2607:fb92:1e81:62f7:91ff:db3e:1ed9:3f92'
const FLY_PROXY = '2a09:8280:1::1:2'
const SIBLING = 'fdaa:0:1::3'
const FORGED = '9.9.9.9'

describe('clientAddress — public path (through Fly Proxy)', () => {
  it('reports the proxy-stamped client and the proxy peer separately', () => {
    expect(clientAddress(req({ 'fly-client-ip': CLIENT }, FLY_PROXY))).toEqual({
      peer: FLY_PROXY,
      forwarded: CLIENT,
    })
  })

  it('ignores X-Forwarded-For entirely, including its spoofable leftmost entry', () => {
    // Exactly the shape observed when a forged XFF is sent: attacker value, then real client,
    // then Fly's own appended address. Reading the left of this list is the classic bypass.
    const addr = clientAddress(
      req(
        { 'fly-client-ip': CLIENT, 'x-forwarded-for': `${FORGED}, ${CLIENT}, ${FLY_PROXY}` },
        FLY_PROXY
      )
    )
    expect(addr.forwarded).toBe(CLIENT)
    expect(addr.forwarded).not.toBe(FORGED)
    expect(addr.peer).not.toBe(FORGED)
  })

  it('takes the LAST value when the header is duplicated — the proxy appends its own', () => {
    // A caller who sends their own Fly-Client-IP can produce an array at the app. The proxy's
    // value arrives last; taking the first would take the caller's.
    expect(clientAddress(req({ 'fly-client-ip': [FORGED, CLIENT] })).forwarded).toBe(CLIENT)
  })

  it('nulls a blank or whitespace-only header rather than keying on empty string', () => {
    // An empty key would silently collapse every such request into one shared bucket.
    expect(clientAddress(req({ 'fly-client-ip': '   ' }, FLY_PROXY)).forwarded).toBeNull()
    expect(clientAddress(req({ 'fly-client-ip': '' }, FLY_PROXY)).forwarded).toBeNull()
  })

  it('trims surrounding whitespace so one address is one bucket', () => {
    expect(clientAddress(req({ 'fly-client-ip': ` ${CLIENT} ` })).forwarded).toBe(CLIENT)
  })
})

describe('clientAddress — private path (direct 6PN, no proxy)', () => {
  it('always reports the unforgeable socket peer', () => {
    // .internal traffic never traverses the proxy, so the peer IS the sibling machine.
    expect(clientAddress(req({}, SIBLING))).toEqual({ peer: SIBLING, forwarded: null })
  })

  it('keeps a forged Fly-Client-IP OUT of peer — the bound a 6PN caller cannot escape', () => {
    // Nothing overwrites the header on this path, so `forwarded` is attacker-chosen and is
    // reported as-is. What matters is that it cannot displace `peer`: a limiter bounding per-peer
    // still pins this caller no matter how it rotates the header.
    const addr = clientAddress(req({ 'fly-client-ip': FORGED }, SIBLING))
    expect(addr.peer).toBe(SIBLING)
    expect(addr.forwarded).toBe(FORGED)
  })

  it('still refuses X-Forwarded-For, which a 6PN caller could forge freely', () => {
    expect(clientAddress(req({ 'x-forwarded-for': FORGED }, SIBLING))).toEqual({
      peer: SIBLING,
      forwarded: null,
    })
  })
})

describe('clientAddress — unknown', () => {
  it('nulls both components when neither header nor socket address is available', () => {
    // Callers must bucket this case separately; an unkeyable request must not become unlimited.
    expect(clientAddress(req({}))).toEqual({ peer: null, forwarded: null })
  })
})

/**
 * Regression guard on the ABSENCE of trustProxy. Fastify 4 accepted a hop count and this service
 * passed 2; Fastify 5 removed hop-count trust and fails closed on a number, so that setting is now
 * silently inert. These drive a real Fastify instance rather than asserting a constant, so the day
 * proxy-addr or Fastify changes semantics underneath us, this fails instead of drifting.
 */
describe('trustProxy is unset — request.ip is the socket peer, never a header-derived value', () => {
  const ipWith = async (trustProxy?: number | boolean, xff?: string) => {
    // undefined reproduces the production options in src/server.ts, which pass no trustProxy.
    const app = Fastify(trustProxy === undefined ? {} : { trustProxy })
    app.get('/', async (request) => ({ ip: request.ip }))
    const res = await app.inject({
      method: 'GET',
      url: '/',
      headers: xff ? { 'x-forwarded-for': xff } : {},
    })
    await app.close()
    return JSON.parse(res.body).ip as string
  }

  // The XFF shape Fly actually delivers, measured against debug.fly.dev.
  const NORMAL = `${CLIENT}, ${FLY_PROXY}`
  const SPOOFED = `${FORGED}, ${CLIENT}, ${FLY_PROXY}`

  it('ignores X-Forwarded-For entirely, on the shape Fly delivers', async () => {
    const ip = await ipWith(undefined, NORMAL)
    expect(ip).not.toBe(CLIENT)
    expect(ip).not.toBe(FLY_PROXY)
  })

  it('cannot be steered by a forged leftmost entry', async () => {
    expect(await ipWith(undefined, SPOOFED)).not.toBe(FORGED)
  })

  it('a numeric trustProxy is INERT on Fastify 5 — do not restore it thinking it works', async () => {
    // Fastify 5 lib/request.js maps a number to a trust function that returns false for every
    // address. The old value 2 resolved to the real client on Fastify 4; here it must not.
    expect(await ipWith(2, NORMAL)).not.toBe(CLIENT)
    expect(await ipWith(2, NORMAL)).toBe(await ipWith(undefined, NORMAL))
  })

  it('trustProxy:true still trusts a forgery — why the option is absent, not set true', async () => {
    expect(await ipWith(true, SPOOFED)).toBe(FORGED)
  })
})
