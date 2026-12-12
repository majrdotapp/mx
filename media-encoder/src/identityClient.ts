/**
 * Key-map client: fetches the key map (token sha256 -> {account, product}) that IdentityCache
 * serves auth from. This client only knows a URL and a static secret, so the key map can move
 * to another host with a config change. Locally, the `keymap` container serves it.
 */

import { config } from './config'
import type { IdentityMap, KeyMap, QuotaBlock } from './identityCache'
import { logEvent } from './logging'

export async function fetchIdentityMap(fetchImpl: typeof fetch = fetch): Promise<KeyMap> {
  if (!config.keyMapUrl || !config.keyMapToken) {
    throw new Error('key map not configured (KEY_MAP_URL / KEY_MAP_TOKEN)')
  }
  const res = await fetchImpl(config.keyMapUrl, {
    headers: { authorization: `Bearer ${config.keyMapToken}` },
    // Bounded: the cache's cooldown handles a timeout here, but an unbounded hang would stall
    // every auth miss behind it. One flat bound for boot and request-path fetches alike — the
    // per-attempt cap that boot's warm-retry budget used to impose went away with the budget.
    signal: AbortSignal.timeout(config.identity.fetchTimeoutMs),
  })
  if (!res.ok) {
    // Drain before throwing: undici pins the socket to the response until the body is
    // consumed or canceled, and a 503-ing key-map service would otherwise leak one connection per
    // cooldown retry for the whole outage. (The ok path consumes via res.json().)
    await res.arrayBuffer().catch(() => undefined)
    throw new Error(`key map fetch failed: HTTP ${res.status}`)
  }
  const body = (await res.json()) as { keys?: unknown; blocked?: unknown }
  if (!body || typeof body.keys !== 'object' || body.keys === null || Array.isArray(body.keys)) {
    throw new Error('key map response malformed')
  }
  const raw = body.keys as Record<string, { account: string; product: string; scopes?: unknown }>
  const map: IdentityMap = {}
  for (const [hash, entry] of Object.entries(raw)) {
    map[hash] = {
      account: entry.account,
      product: entry.product,
      scopes: parseScopes(entry),
    }
  }
  return { identities: map, blocked: parseBlocked(body.blocked) }
}

/** The key map's `blocked` section (the platform's free-tier meter), parsed FAIL-SAFE: absent (an
 *  older key-map service) or a malformed entry — no zone on `resets_at`, a `reason` the key-map service does not send
 *  (null, a number, a value from a future contract) — means no 429 for that key: it is already
 *  absent from `keys`, so the caller gets the ordinary 401, never a 200 and never a misdescribed
 *  429. Logged once per refresh, never per request; never by value. */
function parseBlocked(raw: unknown): Record<string, QuotaBlock> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const blocked: Record<string, QuotaBlock> = {}
  for (const [hash, entry] of Object.entries(raw as Record<string, unknown>)) {
    const e = entry as { reason?: unknown; resets_at?: unknown } | null
    const reason = e?.reason
    const at = parseInstant(e?.resets_at)
    if ((reason !== 'account_quota' && reason !== 'global_quota') || !Number.isFinite(at)) {
      logEvent('key_map_blocked_malformed', {})
      continue
    }
    blocked[hash] = { reason, resetsAt: at }
  }
  return blocked
}

/** A zoned ISO-8601 instant (`2026-10-01T00:00:00+00:00`, `…Z`, any offset) to epoch ms, or NaN.
 *  Built from its parts and round-tripped, never `Date.parse`d: V8 normalizes impossible calendar
 *  dates (`2026-02-30` becomes March 2) where the Python consumers refuse them, and a malformed
 *  entry must take the same fail-safe path on every service. */
export function parseInstant(raw: unknown): number {
  if (typeof raw !== 'string') return Number.NaN
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/.exec(raw)
  if (!m) return Number.NaN
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number)
  const utc = new Date(Date.UTC(y, mo - 1, d, h, mi, s))
  const roundTrips =
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === mo - 1 &&
    utc.getUTCDate() === d &&
    utc.getUTCHours() === h &&
    utc.getUTCMinutes() === mi &&
    utc.getUTCSeconds() === s
  if (!roundTrips) return Number.NaN
  const ms = m[7] ? Number(m[7].padEnd(3, '0').slice(0, 3)) : 0
  const offsetMin = m[8] === 'Z' ? 0 : (m[9] === '-' ? -1 : 1) * (Number(m[10]) * 60 + Number(m[11]))
  if (Math.abs(offsetMin) > 14 * 60) return Number.NaN
  return utc.getTime() + ms - offsetMin * 60_000
}

/** A key-map entry's scope allow-list, parsed FAIL-CLOSED (per-service key scopes).
 *
 *  Absent or null = global (null) — the pre-scoping contract, every grandfathered key, and
 *  older key-map services that serve no field, so deploy order can never widen or break auth. An array of
 *  strings = the allow-list verbatim (unknown names are inert: auth only tests membership of
 *  OUR id — this consumer holds no outside vocabulary and must not pretend to). ANYTHING else —
 *  wrong type, null or nested members (the key-map service deliberately serves malformed rows as-is
 *  rather than failing the whole map) — parses to [] = deny-all, logged once per refresh,
 *  never per request. Malformed narrows, never widens. */
function parseScopes(entry: { account: string; product: string; scopes?: unknown }):
  readonly string[] | null {
  const raw = entry.scopes
  if (raw === undefined || raw === null) return null
  if (Array.isArray(raw) && raw.every((s) => typeof s === 'string')) return raw as string[]
  logEvent('key_map_scope_malformed', {
    account: String(entry.account).slice(0, 200),
    product: String(entry.product).slice(0, 200),
  })
  return []
}
