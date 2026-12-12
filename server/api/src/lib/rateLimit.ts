import { isIP } from 'net'

/**
 * In-memory per-IP token bucket for the GraphQL endpoint.
 *
 * The API is one long-running Node process on a single Fly machine, so an
 * in-process limiter is sufficient — no Redis, no shared state. If the API
 * ever scales to multiple machines the limit simply multiplies by machine
 * count, which is still a working abuse ceiling.
 *
 * The limit is deliberately generous: it exists to stop scripted abuse of the
 * unauthenticated queries, not to throttle the app. A normal iOS app-open
 * fires on the order of 10-20 requests, and mobile clients often share one
 * egress IP (carrier-grade NAT, venue Wi-Fi), so the bucket is sized for a
 * crowd behind one address: a burst of 300 (~15-30 simultaneous app-opens)
 * refilled at 300/minute. That still caps a single address at 5 req/s
 * sustained — an order of magnitude below what a scripted attack wants.
 */

// A mistyped override (negative, zero, NaN) must not take the API offline.
const positiveEnv = (value: string | undefined, fallback: number) => {
  const n = Number(value)
  return Number.isFinite(n) && n >= 1 ? n : fallback
}

export const RATE_LIMIT_BURST = positiveEnv(
  process.env.GRAPHQL_RATE_LIMIT_BURST,
  300
)
export const RATE_LIMIT_PER_MINUTE = positiveEnv(
  process.env.GRAPHQL_RATE_LIMIT_PER_MINUTE,
  300
)

const REFILL_PER_MS = RATE_LIMIT_PER_MINUTE / 60_000

// Prune buckets that have fully refilled and been idle — they are
// indistinguishable from a fresh bucket, so dropping them is lossless.
const IDLE_MS = (RATE_LIMIT_BURST / REFILL_PER_MS) * 2
const PRUNE_INTERVAL_MS = 60_000

type Bucket = { tokens: number; lastRefill: number }

const buckets = new Map<string, Bucket>()
let lastPrune = Date.now()

const prune = (now: number) => {
  if (now - lastPrune < PRUNE_INTERVAL_MS) return
  lastPrune = now
  for (const [key, bucket] of buckets) {
    if (now - bucket.lastRefill > IDLE_MS) buckets.delete(key)
  }
}

/**
 * Collapse an IPv6 address to its /64 prefix. End users typically control an
 * entire /64, so keying buckets on the full address would let one client mint
 * a fresh bucket per request — bypassing the limit and bloating the map.
 * IPv4-mapped IPv6 (::ffff:1.2.3.4) is really IPv4 and keys as such.
 */
const ipv6Prefix = (ip: string): string => {
  const mapped = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i)
  if (mapped) return mapped[1]
  if (isIP(ip) !== 6) return ip

  // Expand the :: compression, then keep the first four hextets (/64).
  const [head, tail] = ip.split('::')
  const headParts = head ? head.split(':') : []
  const tailParts = tail ? tail.split(':') : []
  const missing = 8 - headParts.length - tailParts.length
  const full = [...headParts, ...Array(missing).fill('0'), ...tailParts]
  return `${full.slice(0, 4).join(':')}::/64`
}

/**
 * Extract the bucket key from (lower-cased) request headers. Fly sets
 * Fly-Client-IP on every proxied request; X-Forwarded-For covers local and
 * non-Fly setups. Unknown IPs share one bucket — a fail-safe, not a bypass.
 */
export const clientIp = (
  headers: Record<string, string | undefined> = {}
): string => {
  const raw =
    headers['fly-client-ip'] ||
    headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    'unknown'

  return ipv6Prefix(raw)
}

/**
 * Take one token from the bucket for `ip`. Returns true if the request is
 * allowed, false if the caller is over the limit.
 */
export const allowRequest = (ip: string, now: number = Date.now()): boolean => {
  prune(now)

  let bucket = buckets.get(ip)
  if (!bucket) {
    bucket = { tokens: RATE_LIMIT_BURST, lastRefill: now }
    buckets.set(ip, bucket)
  } else {
    bucket.tokens = Math.min(
      RATE_LIMIT_BURST,
      bucket.tokens + (now - bucket.lastRefill) * REFILL_PER_MS
    )
    bucket.lastRefill = now
  }

  if (bucket.tokens < 1) return false

  bucket.tokens -= 1
  return true
}

/**
 * The full gate decision for one request: true means "reject with a 429".
 *
 * CORS preflights (OPTIONS) are never throttled — they carry no GraphQL work,
 * and a non-2xx preflight response makes the browser reject the exchange as an
 * opaque CORS failure instead of surfacing the 429 to the client. They do not
 * draw a token either, so a preflight can never tip its own real request over
 * the limit.
 */
export const shouldThrottle = (
  httpMethod: string | undefined,
  headers: Record<string, string | undefined> = {},
  now: number = Date.now()
): boolean => {
  if (httpMethod?.toUpperCase() === 'OPTIONS') return false

  return !allowRequest(clientIp(headers), now)
}

/** Test-only: reset limiter state between cases. */
export const resetRateLimiter = () => {
  buckets.clear()
  lastPrune = Date.now()
}
