/**
 * Per-product key auth: the IdentityCache (TokenCache-semantics port), the resolution ladder,
 * the attribution guards, and the key-map client. Pure units — no Fastify, no Redis;
 * server.ts wires these behaviors with thin glue (reply-code mapping, enqueue stamping).
 *
 * The semantics under test: last-known-good through outages, cooldown, loaded-gate.
 */

import { describe, expect, it } from 'vitest'

import {
  callerMismatch,
  canSeeJob,
  insufficientScopeParts,
  internalJobId,
  outOfScope,
  quotaParts,
  resolveCaller,
  UNSTAMPED_ATTRIBUTION,
} from '../src/auth'
import { IdentityCache, sha256hex } from '../src/identityCache'
import { fetchIdentityMap, parseInstant } from '../src/identityClient'

const KEY = 'mk_test-product-key'
const MAJR = { account: 'majr', product: 'majr' }
const OTHER = { account: 'majr', product: 'other' }

function mapWith(entries: Record<string, { account: string; product: string }>) {
  return async () => entries
}

/** A cache with an injectable clock; returns [cache, tick] where tick advances the clock. */
function cacheWith(
  fetchMap: () => Promise<Record<string, { account: string; product: string }>>,
  opts: { ttlMs?: number; cooldownMs?: number; coldCooldownMs?: number } = {}
): [IdentityCache, (ms: number) => void] {
  let now = 0
  const cache = new IdentityCache({ fetchMap, now: () => now, ...opts })
  return [cache, (ms: number) => (now += ms)]
}

describe('IdentityCache', () => {
  it('resolves a known key hash and misses unknown ones', async () => {
    const [cache] = cacheWith(mapWith({ [sha256hex(KEY)]: OTHER }))
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER)
    expect(await cache.resolve(sha256hex('mk_other'))).toBeNull()
    expect(cache.loaded).toBe(true)
  })

  it('serves cached entries within the TTL and refetches after it', async () => {
    let fetches = 0
    const [cache, tick] = cacheWith(
      async () => {
        fetches++
        return fetches === 1 ? { [sha256hex(KEY)]: OTHER } : {}
      },
      { ttlMs: 60_000 }
    )
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER)
    tick(59_000)
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER) // still fresh, no refetch
    expect(fetches).toBe(1)
    tick(2_000) // past the TTL: refetch happens, key was revoked upstream
    expect(await cache.resolve(sha256hex(KEY))).toBeNull()
    expect(fetches).toBe(2)
  })

  it('keeps last-known-good on refresh failure and cools down before retrying', async () => {
    let fetches = 0
    let failing = false
    const [cache, tick] = cacheWith(
      async () => {
        fetches++
        if (failing) throw new Error('key-map service down')
        return { [sha256hex(KEY)]: OTHER }
      },
      { ttlMs: 60_000, cooldownMs: 10_000 }
    )
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER)
    failing = true
    tick(61_000) // TTL expired; refresh fails -> last-known-good still serves the key
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER)
    expect(fetches).toBe(2)
    tick(5_000) // inside the cooldown: no fetch attempt at all
    await cache.resolve(sha256hex(KEY))
    expect(fetches).toBe(2)
    tick(6_000) // cooldown over: retries (and fails again, still last-known-good)
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER)
    expect(fetches).toBe(3)
    expect(cache.loaded).toBe(true) // loaded stays true once ever-loaded
  })

  it('retries at the cold cadence before first load, then the outage cooldown once loaded', async () => {
    // Pre-first-load there is no last-known-good to protect — every keyed request 503s — so
    // failures retry at the fast COLD cadence. Once a map has
    // loaded, failures fall back to the long outage cooldown: last-known-good keeps serving and
    // nothing is gained by hammering the key-map service.
    let fetches = 0
    let failing = true
    const [cache, tick] = cacheWith(
      async () => {
        fetches++
        if (failing) throw new Error('key-map service waking')
        return { [sha256hex(KEY)]: OTHER }
      },
      { ttlMs: 60_000, cooldownMs: 10_000, coldCooldownMs: 1_000 }
    )
    expect(await cache.resolve(sha256hex(KEY))).toBeNull() // boot-race failure at t=0
    tick(500)
    expect(await cache.resolve(sha256hex(KEY))).toBeNull()
    expect(fetches).toBe(1) // inside the cold cooldown: no refetch storm

    tick(600) // past the COLD cooldown — nowhere near the 10s outage cooldown
    expect(await cache.resolve(sha256hex(KEY))).toBeNull()
    expect(fetches).toBe(2)

    failing = false
    tick(1_100) // key-map service awake: the request path itself heals the cache
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER)
    expect(cache.loaded).toBe(true)

    failing = true
    tick(61_000) // TTL expired, refresh fails: last-known-good + the FULL outage cooldown
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER)
    expect(fetches).toBe(4)
    tick(2_000) // a cold-cadence retry would fire here; loaded => it must not
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER)
    expect(fetches).toBe(4)
  })

  it('anchors the failure cooldown at failure time, not at fetch start', async () => {
    // The cold cadence (1s) is SHORTER than the fetch timeout the
    // failure rides in on (2s KEY_MAP_FETCH_TIMEOUT_MS), so anchoring the cooldown at entry arms
    // an already-expired retryAfter: during a pre-first-load key-map outage, requests then chain
    // back-to-back blocking fetches with no gap — single-flighted, so bounded, but each request
    // serially eats a whole fetch timeout. The cooldown must run from the FAILURE.
    let now = 0
    const starts: number[] = []
    const cache = new IdentityCache({
      fetchMap: async () => {
        starts.push(now)
        now += 2_000 // the key-map service never answers: the attempt burns its full timeout, then fails
        throw new Error('key-map service down')
      },
      ttlMs: 60_000,
      cooldownMs: 10_000,
      coldCooldownMs: 1_000,
      now: () => now,
    })
    expect(await cache.resolve(sha256hex(KEY))).toBeNull() // starts t=0, fails t=2_000
    expect(starts).toEqual([0])

    now = 2_001 // one ms after the failure — entry-anchored, retryAfter was t=1_000: long expired
    expect(await cache.resolve(sha256hex(KEY))).toBeNull()
    expect(starts).toEqual([0]) // no immediate retry: the cooldown is armed from t=2_000

    now = 3_000 // failure + the full cold cooldown: the retry is allowed exactly here
    expect(await cache.resolve(sha256hex(KEY))).toBeNull()
    expect(starts).toEqual([0, 3_000])
  })

  it('warm performs exactly one best-effort attempt and never holds boot beyond it', async () => {
    // The whole boot contract since the warm-retry budget was dropped: one fetch, no retry loop,
    // no sleeps — so the hold is one fetch timeout and nothing has to be sized against the
    // health-check grace. A failing key-map service must not turn boot into a retry loop.
    let now = 0
    let fetches = 0
    const cache = new IdentityCache({
      fetchMap: async () => {
        fetches++
        throw new Error('key-map service down')
      },
      coldCooldownMs: 1_000,
      now: () => now,
    })
    expect(await cache.warm()).toBe(false)
    expect(fetches).toBe(1)
    expect(now).toBe(0) // no clock advanced: warm never slept
  })

  it('a failed warm is contained: the request path heals at the cold cadence', async () => {
    // Genuine outage at the instant of boot. Boot proceeds (never crashes), the fail-closed 503
    // contract holds while the map has never loaded, and the request path itself heals one cold
    // cooldown later once the key-map service returns — no restart, no long cooldown to wait out. This is
    // why a single warm attempt suffices.
    let now = 0
    let failing = true
    const cache = new IdentityCache({
      fetchMap: async () => {
        if (failing) throw new Error('key-map service down')
        return { [sha256hex(KEY)]: OTHER }
      },
      ttlMs: 60_000,
      cooldownMs: 10_000,
      coldCooldownMs: 1_000,
      now: () => now,
    })
    expect(await cache.warm()).toBe(false)
    expect(cache.loaded).toBe(false)
    expect(await cache.resolve(sha256hex(KEY))).toBeNull() // still fail-closed: never loaded

    failing = false
    now += 1_500 // one cold cooldown later, a plain request reloads the map
    expect(await cache.resolve(sha256hex(KEY))).toEqual(OTHER)
    expect(cache.loaded).toBe(true)
  })

  it('never reports loaded until a fetch has succeeded', async () => {
    const [cache, tick] = cacheWith(async () => {
      throw new Error('key-map service down')
    })
    expect(cache.loaded).toBe(false)
    expect(await cache.resolve(sha256hex(KEY))).toBeNull()
    expect(cache.loaded).toBe(false)
    tick(11_000)
    await cache.warm()
    expect(cache.loaded).toBe(false)
  })

  it('single-flights concurrent refreshes', async () => {
    let fetches = 0
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const [cache] = cacheWith(async () => {
      fetches++
      await gate
      return { [sha256hex(KEY)]: OTHER }
    })
    const a = cache.resolve(sha256hex(KEY))
    const b = cache.resolve(sha256hex(KEY))
    release()
    expect(await a).toEqual(OTHER)
    expect(await b).toEqual(OTHER)
    expect(fetches).toBe(1)
  })
})

describe('resolveCaller ladder', () => {
  it('is unconfigured when key auth is absent', async () => {
    expect(await resolveCaller(`Bearer ${KEY}`, { cache: null })).toEqual({
      kind: 'unconfigured',
    })
  })

  it('401s missing, malformed, and empty bearers', async () => {
    const [cache] = cacheWith(mapWith({}))
    for (const header of [undefined, 'Basic abc', 'Bearer ', `bearer ${KEY}`]) {
      expect((await resolveCaller(header, { cache })).kind).toBe('unauthorized')
    }
  })

  it('identifies a known key as its product', async () => {
    const [cache] = cacheWith(mapWith({ [sha256hex(KEY)]: OTHER }))
    expect(await resolveCaller(`Bearer ${KEY}`, { cache })).toEqual({
      kind: 'identified',
      identity: OTHER,
    })
  })

  it('answers retry (not 401) for an unknown key while the cache has never loaded', async () => {
    // The parity rule: a cold boot with the key-map service down cannot tell valid keys from
    // invalid ones, so it must answer a retryable 503, never a definitive "rotate your key" 401.
    const [cache] = cacheWith(async () => {
      throw new Error('key-map service down')
    })
    expect((await resolveCaller(`Bearer ${KEY}`, { cache })).kind).toBe('retry')
  })

  it('gives a definitive 401 for an unknown key once the cache has loaded', async () => {
    const [cache] = cacheWith(mapWith({}))
    await cache.warm()
    expect((await resolveCaller(`Bearer ${KEY}`, { cache })).kind).toBe('unauthorized')
  })

  it('keeps identifying a known key through a key-map outage (last-known-good)', async () => {
    let failing = false
    const [cache, tick] = cacheWith(async () => {
      if (failing) throw new Error('key-map service down')
      return { [sha256hex(KEY)]: OTHER }
    })
    await cache.warm()
    failing = true
    tick(61_000)
    const result = await resolveCaller(`Bearer ${KEY}`, { cache })
    expect(result.kind).toBe('identified')
  })
})

describe('attribution guards', () => {
  it('rejects a key-authed body claiming another product', () => {
    expect(callerMismatch('majr', OTHER)).toBe(true)
    expect(callerMismatch('other', OTHER)).toBe(false)
  })

  it('scopes job visibility to the owning product; unstamped jobs belong to UNSTAMPED_ATTRIBUTION', () => {
    expect(canSeeJob(OTHER, OTHER)).toBe(true)
    expect(canSeeJob(OTHER, MAJR)).toBe(false) // cross-product: hidden
    // Unstamped data is possible only on jobs retained from before attribution stamping (all
    // enqueued by majr): keyed majr owns them, another product's key never does.
    expect(canSeeJob(undefined, MAJR)).toBe(true)
    expect(canSeeJob(undefined, OTHER)).toBe(false)
  })

  it('namespaces the queue id per product: same jobId, different products, no collision', () => {
    // The jobId space is per product: two products may use the same caller-chosen
    // id and get independent jobs — never a 409, never an existence probe.
    expect(internalJobId(OTHER, 'upload-123')).not.toBe(internalJobId(MAJR, 'upload-123'))
    // Stable within a product (idempotent re-POST hits the same queue id) …
    expect(internalJobId(OTHER, 'upload-123')).toBe(internalJobId(OTHER, 'upload-123'))
    // … and UNSTAMPED_ATTRIBUTION resolves to majr/majr, so a retained pre-stamping job dedups
    // against a re-POST by keyed majr.
    expect(internalJobId(UNSTAMPED_ATTRIBUTION, 'u1')).toBe(internalJobId(MAJR, 'u1'))
    // Pin the shape GET's namespaced lookup depends on. '/' is outside the jobId charset and
    // NOT BullMQ's reserved ':' (v5 rejects custom ids containing ':'). Real product names
    // percent-encode to themselves, so the format is unchanged for every product that exists.
    expect(internalJobId(MAJR, 'u1')).toBe('majr/majr/u1')
    expect(internalJobId(MAJR, 'u1')).not.toContain(':')
    // The identity store vets names for EXISTENCE only — '/' is legal inside them, so the
    // segments must be encoded to keep composition injective: account 'a' +
    // product 'b/c' must never collide with account 'a/b' + product 'c'.
    expect(internalJobId({ account: 'a', product: 'b/c' }, 'u1')).not.toBe(
      internalJobId({ account: 'a/b', product: 'c' }, 'u1')
    )
  })
})

describe('per-service key scopes', () => {
  const SEO_ONLY = { account: 'beta', product: 'seo-tester-1', scopes: ['seo'] }
  const ME_SCOPED = { account: 'majr', product: 'majr', scopes: ['media-encoding'] }

  it('global (null or absent scopes) and own-service-scoped keys are identified', async () => {
    for (const identity of [OTHER, { ...OTHER, scopes: null }, ME_SCOPED]) {
      const [cache] = cacheWith(mapWith({ [sha256hex(KEY)]: identity }))
      const result = await resolveCaller(`Bearer ${KEY}`, { cache })
      expect(result.kind).toBe('identified')
    }
  })

  it('a key scoped elsewhere is forbidden — with the identity, never a 401 or 503', async () => {
    const [cache] = cacheWith(mapWith({ [sha256hex(KEY)]: SEO_ONLY }))
    const result = await resolveCaller(`Bearer ${KEY}`, { cache })
    expect(result).toEqual({ kind: 'forbidden', identity: SEO_ONLY })
  })

  it('deny-all [] and unknown scope names are forbidden (membership just fails)', async () => {
    for (const scopes of [[], ['nope', 'sseo']]) {
      const [cache] = cacheWith(mapWith({ [sha256hex(KEY)]: { ...OTHER, scopes } }))
      const result = await resolveCaller(`Bearer ${KEY}`, { cache })
      expect(result.kind).toBe('forbidden')
    }
  })

  it('narrowing propagates on cache refresh: identified -> forbidden across one TTL', async () => {
    let fetches = 0
    const [cache, tick] = cacheWith(
      async () => {
        fetches++
        return {
          [sha256hex(KEY)]: fetches === 1 ? { ...OTHER, scopes: null } : SEO_ONLY,
        }
      },
      { ttlMs: 60_000 }
    )
    expect((await resolveCaller(`Bearer ${KEY}`, { cache })).kind).toBe('identified')
    tick(61_000)
    expect((await resolveCaller(`Bearer ${KEY}`, { cache })).kind).toBe('forbidden')
  })

  it('insufficientScopeParts carries the shared 403 contract (machine remediation)', () => {
    const { body, headers } = insufficientScopeParts(SEO_ONLY)
    expect(body).toEqual({
      type: 'https://majr.app/problems/insufficient-service-scope',
      title: 'API key not scoped for this service',
      status: 403,
      detail: "This key is valid but not scoped for 'media-encoding'. Its scoped services: seo.",
      code: 'insufficient_service_scope',
      required_scope: 'media-encoding',
      granted_scopes: ['seo'],
    })
    expect(headers).toEqual({
      'www-authenticate': 'Bearer error="insufficient_scope", scope="media-encoding"',
    })
    // Deny-all: granted_scopes [] and a readable detail, never a crash.
    expect(insufficientScopeParts({ ...OTHER, scopes: [] }).body.granted_scopes).toEqual([])
  })

  it('outOfScope: null/absent = global; membership of our own id; [] denies', () => {
    expect(outOfScope(OTHER)).toBe(false) // absent (attribution shape) = not scope-limited
    expect(outOfScope({ ...OTHER, scopes: null })).toBe(false)
    expect(outOfScope(ME_SCOPED)).toBe(false)
    expect(outOfScope(SEO_ONLY)).toBe(true)
    expect(outOfScope({ ...OTHER, scopes: [] })).toBe(true)
  })

  it('fetchIdentityMap parses scopes FAIL-CLOSED: malformed narrows to [], never widens', async () => {
    const { config } = await import('../src/config')
    const mutable = config as unknown as { keyMapUrl: string; keyMapToken: string }
    const prior = { url: mutable.keyMapUrl, token: mutable.keyMapToken }
    mutable.keyMapUrl = 'https://keymap.example/v1/keys/map'
    mutable.keyMapToken = 'km-secret'
    const ok = (body: unknown) =>
      (async () => new Response(JSON.stringify(body), { status: 200 })) as typeof fetch
    try {
      const keys = {
        'h-wide': { account: 'majr', product: 'wide' }, // old contract: absent -> null, forever
        'h-null': { account: 'majr', product: 'null', scopes: null },
        'h-seo': { account: 'majr', product: 'seo-only', scopes: ['seo'] },
        'h-empty': { account: 'majr', product: 'empty', scopes: [] }, // valid deny-all state
        'h-str': { account: 'majr', product: 'str', scopes: 'seo' },
        'h-nullmember': { account: 'majr', product: 'nullm', scopes: ['seo', null] },
        'h-nested': { account: 'majr', product: 'nested', scopes: [['seo']] },
      }
      const { identities: map } = await fetchIdentityMap(ok({ keys }))
      expect(map['h-wide'].scopes).toBeNull()
      expect(map['h-null'].scopes).toBeNull()
      expect(map['h-seo'].scopes).toEqual(['seo'])
      expect(map['h-empty'].scopes).toEqual([])
      expect(map['h-str'].scopes).toEqual([]) // wrong type -> deny-all
      expect(map['h-nullmember'].scopes).toEqual([]) // null member -> deny-all
      expect(map['h-nested'].scopes).toEqual([]) // nested array -> deny-all
    } finally {
      mutable.keyMapUrl = prior.url
      mutable.keyMapToken = prior.token
    }
  })
})


describe('fetchIdentityMap', () => {
  const ok = (body: unknown) =>
    (async () => new Response(JSON.stringify(body), { status: 200 })) as typeof fetch

  it('throws when the key-map service is not configured', async () => {
    // config reads env at import; in tests both vars are unset.
    await expect(fetchIdentityMap()).rejects.toThrow(/key map not configured/)
  })

  it('unwraps the keys map on 200 (with config injected via env would be exercised in deploy)', async () => {
    // Exercise the parsing halves directly with a stubbed fetch by faking config presence.
    const { config } = await import('../src/config')
    const mutable = config as unknown as { keyMapUrl: string; keyMapToken: string }
    const prior = { url: mutable.keyMapUrl, token: mutable.keyMapToken }
    mutable.keyMapUrl = 'https://keymap.example/v1/keys/map'
    mutable.keyMapToken = 'km-secret'
    try {
      const keys = { [sha256hex(KEY)]: OTHER }
      // Entries are NORMALIZED at fetch: absent scopes -> null (global's one spelling).
      await expect(fetchIdentityMap(ok({ keys }))).resolves.toEqual({
        identities: { [sha256hex(KEY)]: { ...OTHER, scopes: null } },
        blocked: {},
      })
      await expect(fetchIdentityMap(ok({ nope: true }))).rejects.toThrow(/malformed/)
      let served: Response | undefined
      const failing = (async () => (served = new Response('x', { status: 503 }))) as typeof fetch
      await expect(fetchIdentityMap(failing)).rejects.toThrow(/HTTP 503/)
      // The error path must still consume the body: undici pins the socket to the response
      // until it is drained, and the key-map service 503s once per cooldown for a whole outage.
      expect(served?.bodyUsed).toBe(true)
    } finally {
      mutable.keyMapUrl = prior.url
      mutable.keyMapToken = prior.token
    }
  })
})

describe('the 429 rung: the platform\'s free-tier meter (key map `blocked`)', () => {
  const RESETS_AT = Date.UTC(2026, 9, 1) // 2026-10-01T00:00:00Z
  const BLOCK = { reason: 'account_quota', resetsAt: RESETS_AT } as const

  it('a blocked key resolves to a quota verdict, from the same poll as the identities', async () => {
    const keyMap = { identities: { 'h-other': OTHER }, blocked: { [sha256hex(KEY)]: BLOCK } }
    const cache = new IdentityCache({ fetchMap: async () => keyMap, now: () => 0 })
    expect(await resolveCaller(`Bearer ${KEY}`, { cache })).toEqual({ kind: 'quota', block: BLOCK })
    expect(await cache.resolve('h-other')).toEqual(OTHER)
    expect(cache.block('h-other')).toBeNull()
  })

  it('a bare identity map (older fetchers) blocks nothing; a block lifts on the next poll', async () => {
    const [bare] = cacheWith(mapWith({ [sha256hex(KEY)]: OTHER }))
    expect((await resolveCaller(`Bearer ${KEY}`, { cache: bare })).kind).toBe('identified')
    expect(bare.block(sha256hex(KEY))).toBeNull()
    let now = 0
    const polls = [
      { identities: {}, blocked: { [sha256hex(KEY)]: BLOCK } },
      { identities: { [sha256hex(KEY)]: OTHER }, blocked: {} },
    ]
    const cache = new IdentityCache({ fetchMap: async () => polls.shift()!, now: () => now, ttlMs: 60_000 })
    expect((await resolveCaller(`Bearer ${KEY}`, { cache })).kind).toBe('quota')
    now = 61_000
    expect((await resolveCaller(`Bearer ${KEY}`, { cache })).kind).toBe('identified')
    expect(cache.block(sha256hex(KEY))).toBeNull()
  })

  it('quotaParts carries the shared 429 contract and counts Retry-After down from now', () => {
    const now = RESETS_AT - 2 * 3600_000
    const { body, headers } = quotaParts(BLOCK, now)
    expect(body).toEqual({
      type: 'https://majr.app/problems/free-tier-quota',
      title: 'Free-tier quota reached',
      status: 429,
      detail:
        "This key's free-tier calls for the month are used; it works again at " +
        '2026-10-01T00:00:00+00:00.',
      code: 'free_tier_quota',
      reason: 'account_quota',
      resets_at: '2026-10-01T00:00:00+00:00',
    })
    expect(headers).toEqual({ 'retry-after': '7200' })
    const paused = quotaParts({ reason: 'global_quota', resetsAt: RESETS_AT }, now)
    expect(paused.body.detail).toContain('paused')
    // A stale poll past the reset waits a second, never zero or negative.
    expect(quotaParts(BLOCK, RESETS_AT + 60_000).headers['retry-after']).toBe('1')
  })

  it('parseInstant refuses what Python refuses: impossible dates and times, unzoned or malformed strings', () => {
    expect(parseInstant('2026-10-01T00:00:00+00:00')).toBe(RESETS_AT)
    expect(parseInstant('2026-10-01T00:00:00Z')).toBe(RESETS_AT)
    expect(parseInstant('2026-10-01T02:00:00+02:00')).toBe(RESETS_AT) // any offset, same instant
    expect(parseInstant('2026-09-30T19:00:00.250-05:00')).toBe(RESETS_AT + 250)
    for (const bad of [
      '2026-02-30T00:00:00+00:00', // V8's Date.parse would say March 2
      '2026-10-01T24:00:00+00:00',
      '2026-10-01T00:60:00Z',
      '2026-10-01T00:00:00', // no zone
      '2026-10-01', // no time
      '2026-10-01T00:00:00+15:00', // no such offset
      'Wed Oct 01 2026',
      42,
      null,
    ]) {
      expect(parseInstant(bad), String(bad)).toBeNaN()
    }
  })

  it('fetchIdentityMap parses `blocked` FAIL-SAFE: malformed entries drop, an older key-map service sends none', async () => {
    const { config } = await import('../src/config')
    const mutable = config as unknown as { keyMapUrl: string; keyMapToken: string }
    const prior = { url: mutable.keyMapUrl, token: mutable.keyMapToken }
    mutable.keyMapUrl = 'https://keymap.example/v1/keys/map'
    mutable.keyMapToken = 'km-secret'
    const ok = (body: unknown) =>
      (async () => new Response(JSON.stringify(body), { status: 200 })) as typeof fetch
    try {
      const keys = { 'h-live': { account: 'majr', product: 'other' } }
      const blocked = {
        'h-over': { reason: 'account_quota', resets_at: '2026-10-01T00:00:00+00:00', retry_after: 12 },
        'h-naive': { reason: 'account_quota', resets_at: '2026-10-01T00:00:00' }, // no zone: dropped
        'h-bare': { reason: 'global_quota' }, // no reset instant: dropped
        'h-later': { reason: 'later', resets_at: '2026-10-01T00:00:00+00:00' }, // unknown reason: dropped
        'h-null': { reason: null, resets_at: '2026-10-01T00:00:00+00:00' }, // never a misdescribed 429
        'h-feb30': { reason: 'account_quota', resets_at: '2026-02-30T00:00:00+00:00' }, // no such day
      }
      const map = await fetchIdentityMap(ok({ keys, blocked }))
      expect(Object.keys(map.identities)).toEqual(['h-live'])
      expect(map.blocked).toEqual({ 'h-over': { reason: 'account_quota', resetsAt: RESETS_AT } })
      expect((await fetchIdentityMap(ok({ keys }))).blocked).toEqual({})
    } finally {
      mutable.keyMapUrl = prior.url
      mutable.keyMapToken = prior.token
    }
  })
})
