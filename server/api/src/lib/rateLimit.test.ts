import {
  allowRequest,
  clientIp,
  resetRateLimiter,
  shouldThrottle,
  RATE_LIMIT_BURST,
} from './rateLimit'

describe('clientIp', () => {
  it('prefers Fly-Client-IP', () => {
    expect(
      clientIp({ 'fly-client-ip': '1.2.3.4', 'x-forwarded-for': '5.6.7.8' })
    ).toEqual('1.2.3.4')
  })

  it('falls back to the first X-Forwarded-For entry', () => {
    expect(clientIp({ 'x-forwarded-for': '5.6.7.8, 9.9.9.9' })).toEqual(
      '5.6.7.8'
    )
  })

  it('returns a shared key when no IP header is present', () => {
    expect(clientIp({})).toEqual('unknown')
    expect(clientIp()).toEqual('unknown')
  })

  it('collapses IPv6 addresses to their /64 prefix', () => {
    // Same /64, different interface identifiers — one bucket.
    expect(clientIp({ 'fly-client-ip': '2001:db8:abcd:12:1:2:3:4' })).toEqual(
      '2001:db8:abcd:12::/64'
    )
    expect(clientIp({ 'fly-client-ip': '2001:db8:abcd:12:ffff::1' })).toEqual(
      '2001:db8:abcd:12::/64'
    )
    // Different /64 — different bucket.
    expect(clientIp({ 'fly-client-ip': '2001:db8:abcd:13::1' })).toEqual(
      '2001:db8:abcd:13::/64'
    )
  })

  it('expands leading :: compression correctly', () => {
    expect(clientIp({ 'fly-client-ip': '::1' })).toEqual('0:0:0:0::/64')
  })

  it('keys IPv4-mapped IPv6 as plain IPv4', () => {
    expect(clientIp({ 'fly-client-ip': '::ffff:1.2.3.4' })).toEqual('1.2.3.4')
  })
})

describe('allowRequest', () => {
  beforeEach(() => resetRateLimiter())

  it('allows a normal burst', () => {
    const now = Date.now()
    for (let i = 0; i < RATE_LIMIT_BURST; i++) {
      expect(allowRequest('10.0.0.1', now)).toBe(true)
    }
  })

  it('rejects once the bucket is drained', () => {
    const now = Date.now()
    for (let i = 0; i < RATE_LIMIT_BURST; i++) allowRequest('10.0.0.2', now)

    expect(allowRequest('10.0.0.2', now)).toBe(false)
  })

  it('tracks each IP independently', () => {
    const now = Date.now()
    for (let i = 0; i <= RATE_LIMIT_BURST; i++) allowRequest('10.0.0.3', now)

    expect(allowRequest('10.0.0.3', now)).toBe(false)
    expect(allowRequest('10.0.0.4', now)).toBe(true)
  })

  it('refills over time', () => {
    const now = Date.now()
    for (let i = 0; i <= RATE_LIMIT_BURST; i++) allowRequest('10.0.0.5', now)
    expect(allowRequest('10.0.0.5', now)).toBe(false)

    // 300/minute refill: one second buys back five tokens.
    expect(allowRequest('10.0.0.5', now + 1_000)).toBe(true)
  })
})

describe('shouldThrottle', () => {
  beforeEach(() => resetRateLimiter())

  const headers = { 'fly-client-ip': '10.0.0.6' }

  it('lets a CORS preflight through even when the bucket is exhausted', () => {
    const now = Date.now()
    // Drain the bucket completely: the next POST is rejected.
    for (let i = 0; i <= RATE_LIMIT_BURST; i++) allowRequest('10.0.0.6', now)
    expect(shouldThrottle('POST', headers, now)).toBe(true)

    // The browser's preflight must still succeed so the real request's 429
    // (and its Retry-After) is visible to the client instead of an opaque
    // CORS failure. Method casing must not matter.
    expect(shouldThrottle('OPTIONS', headers, now)).toBe(false)
    expect(shouldThrottle('options', headers, now)).toBe(false)
  })

  it('does not spend a token on a preflight', () => {
    const now = Date.now()
    // Leave exactly one token, then preflight: the real request still fits.
    for (let i = 0; i < RATE_LIMIT_BURST - 1; i++) {
      allowRequest('10.0.0.6', now)
    }
    expect(shouldThrottle('OPTIONS', headers, now)).toBe(false)
    expect(shouldThrottle('POST', headers, now)).toBe(false)
    expect(shouldThrottle('POST', headers, now)).toBe(true)
  })

  it('throttles non-preflight methods once the bucket drains', () => {
    const now = Date.now()
    for (let i = 0; i <= RATE_LIMIT_BURST; i++) allowRequest('10.0.0.7', now)

    expect(shouldThrottle('POST', { 'fly-client-ip': '10.0.0.7' }, now)).toBe(
      true
    )
    expect(shouldThrottle('GET', { 'fly-client-ip': '10.0.0.7' }, now)).toBe(
      true
    )
  })
})
