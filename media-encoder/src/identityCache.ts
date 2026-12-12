/**
 * Per-product API-key auth, half 1: the in-process identity cache.
 *
 * Semantics:
 *   - token sha256 -> CallerIdentity map, refreshed on a TTL from the service-key-map service key map
 *   - last-known-good on refresh failure: the key-map service being down never fails a request that
 *     presents an already-known key (fail-open for known keys, fail-closed for unknown)
 *   - retry cooldown so an outage doesn't tax every request with a fetch timeout; two-speed:
 *     long once a map has loaded, short before first load — pre-load there is no last-known-good
 *     to serve, so every keyed request 503s until a fetch lands and that window must stay short
 *     (with one long cooldown, every request would 503 for the full cooldown)
 *   - `loaded` flips true after the FIRST successful fetch; until then an unknown key means
 *     "store unreachable" (retryable 503), never "invalid key" (a misleading 401 would tell a
 *     correctly-configured consumer to rotate a key that is fine)
 *
 * Unsalted sha256 is deliberate: keys are high-entropy random secrets
 * (no rainbow risk) and the bare digest doubles as the O(1) lookup key.
 */

import { createHash } from 'node:crypto'

import { logEvent } from './logging'

// scopes (per-service key scopes, /v1/keys/map contract): null = global — every pre-scoping
// key, explicitly global mints, and older key-map services that serve no field. A populated array = the
// exact allow-list this service tests its own id against; [] = deny-all. Always clean strings by
// construction: identityClient's parse coerces malformed values (wrong types, null/nested
// members) to [] — deny-all, never global — before they reach identity. OPTIONAL because
// CallerIdentity doubles as the ATTRIBUTION shape stamped on jobs (provenance, no scope
// semantics — those objects predate scoping and never carry the field); auth identities always
// come from the parsed cache, so absent means "not an auth identity", and the membership check
// treats it as global only for such non-key paths.
export type CallerIdentity = { account: string; product: string; scopes?: readonly string[] | null }
export type IdentityMap = Record<string, CallerIdentity>

/** A key the platform refuses right now: the self-serve free-tier meter (the key
 *  map's `blocked` section). `reason` is 'account_quota' (this builder's calls for the
 *  month are used) or 'global_quota' (every self-serve account is paused for the day); `resetsAt`
 *  is the epoch-ms instant the window rolls over. Retry-After is derived from it at answer time,
 *  never from the age of the poll. */
export type QuotaReason = 'account_quota' | 'global_quota' // the only reasons the key-map service sends
export type QuotaBlock = { reason: QuotaReason; resetsAt: number }
/** One poll of GET /v1/keys/map: the identities to serve, and the keys to refuse with a 429. A
 *  blocked key is never in `identities` — a consumer that ignores `blocked` fails closed. */
export type KeyMap = { identities: IdentityMap; blocked: Record<string, QuotaBlock> }

function isKeyMap(fetched: IdentityMap | KeyMap): fetched is KeyMap {
  // An identity map is keyed by sha256 hex digests, so these two names can never be hashes.
  return 'identities' in fetched && 'blocked' in fetched
}

export function sha256hex(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export class IdentityCache {
  private map: IdentityMap = {}
  private blocked: Record<string, QuotaBlock> = {}
  private freshUntil = Number.NEGATIVE_INFINITY
  private retryAfter = Number.NEGATIVE_INFINITY
  private hasLoaded = false
  private inflight: Promise<void> | null = null

  constructor(
    private readonly opts: {
      fetchMap: () => Promise<IdentityMap | KeyMap>
      ttlMs?: number
      cooldownMs?: number
      // Failure cooldown BEFORE the first successful load: there is no last-known-good to protect
      // yet, so fast retries are the difference between a brief blip and a full-cooldown window
      // in which every keyed request 503s.
      coldCooldownMs?: number
      now?: () => number // injectable clock for tests
    }
  ) {}

  private get coldCooldownMs(): number {
    return this.opts.coldCooldownMs ?? 1_000
  }

  /** True after the first successful fetch — the "can I give a definitive 401?" gate. */
  get loaded(): boolean {
    return this.hasLoaded
  }

  async resolve(tokenHash: string): Promise<CallerIdentity | null> {
    await this.maybeRefresh()
    return this.map[tokenHash] ?? null
  }

  /** The free-tier meter's verdict on a key resolve() just returned null for. No refresh of its
   *  own: the same poll answers both, so the two can never disagree. */
  block(tokenHash: string): QuotaBlock | null {
    return this.blocked[tokenHash] ?? null
  }

  /**
   * Initial load (server start): ONE best-effort fetch before the port binds, so the first keyed
   * requests are served from an already-loaded map.
   *
   * This used to retry at the cold cadence inside a hard time budget (sleeps and per-attempt fetch
   * timeouts both capped to what remained of it). That existed because the key-map host also
   * scaled to zero, so a cold boot's first fetch was usually what WOKE it — and then lost the race
   * it had itself started. Keep the key-map host warm: then there is no wake to race, and no
   * budget to bound.
   *
   * Failure is contained exactly as it was, which is why one attempt suffices — maybeRefresh keeps
   * last-known-good (there is none pre-first-load), boot proceeds rather than crashing, and the
   * request path keeps retrying at the cold cadence until a fetch lands, answering retryable 503s
   * meanwhile. The only loss versus the retry loop: a transient failure at the instant of boot is
   * now resolved by the request path one cooldown later instead of during boot.
   */
  async warm(): Promise<boolean> {
    await this.maybeRefresh()
    return this.hasLoaded
  }

  private async maybeRefresh(): Promise<void> {
    const now = (this.opts.now ?? Date.now)()
    if (now < this.freshUntil || now < this.retryAfter) return
    // Single-flight: concurrent resolves share one fetch instead of stampeding the key-map service.
    if (this.inflight) {
      await this.inflight
      return
    }
    this.inflight = (async () => {
      try {
        const fetched = await this.opts.fetchMap()
        if (isKeyMap(fetched)) {
          this.map = fetched.identities
          this.blocked = fetched.blocked
        } else {
          // A bare identity map (older fetchers, most tests): nothing is blocked.
          this.map = fetched
          this.blocked = {}
        }
        // Anchored at ENTRY, unlike the failure path below: the map is only known to be current
        // as of the moment the fetch was issued, so the fetch's own duration is spent TTL.
        this.freshUntil = now + (this.opts.ttlMs ?? 60_000)
        this.hasLoaded = true
      } catch (err) {
        // Keep last-known-good; retry after the cooldown. Pre-first-load there is no last-known-
        // good — every keyed request 503s until a fetch lands — so retry at the fast cold cadence,
        // not the outage cooldown. Anchor on a FRESH clock read: a
        // fetch that fails SLOWER than the cadence (the 2s KEY_MAP_FETCH_TIMEOUT_MS vs the 1s cold
        // cooldown) would otherwise arm an ALREADY-EXPIRED retryAfter from the entry timestamp,
        // and requests would chain back-to-back blocking fetches against a down key-map service with no gap
        // — single-flighted, so bounded, but each request serially eats a whole fetch timeout.
        this.retryAfter =
          (this.opts.now ?? Date.now)() +
          (this.hasLoaded ? this.opts.cooldownMs ?? 10_000 : this.coldCooldownMs)
        logEvent('identity_cache_refresh_failed', {
          error: err instanceof Error ? err.message : String(err),
          loaded: this.hasLoaded,
        })
      } finally {
        this.inflight = null
      }
    })()
    await this.inflight
  }
}
