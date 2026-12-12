/**
 * Atomic tenant/jobId reservation. ioredis is mocked with an in-memory store
 * whose `eval` implements the three Lua scripts' logic — atomic SET-NX-compare acquire, compare-and-
 * delete release, and compare-and-EXTEND — plus TTL bookkeeping against a
 * controllable clock, so this exercises the real key derivation, canonical run-token fingerprinting
 *, TTL policy, acquire/match/conflict semantics, and the reservation-extension boundary
 * with no infrastructure.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import type { NormalizedEncodeRequest } from '../src/contract'

type Entry = { token: string; expireAtMs: number }
const store = vi.hoisted(() => new Map<string, Entry>())
// A controllable clock: tests that simulate delayed completion set `clock.ms`; otherwise real time.
const clock = vi.hoisted(() => ({ ms: null as number | null }))

vi.mock('ioredis', () => {
  const nowMs = () => clock.ms ?? Date.now()
  return {
    default: class MockRedis {
      // Interprets acquire (SET NX), release (compare-and-DEL), and extend (compare-and-PEXPIREAT).
      async eval(script: string, _numKeys: number, key: string, ...args: string[]) {
        const now = nowMs()
        const live = store.get(key)
        if (live && live.expireAtMs <= now) store.delete(key) // lazy expiry
        if (script.includes("'NX'")) {
          const [token, ttl] = args
          const existing = store.get(key)
          if (existing) return existing.token === token ? 'match' : 'conflict'
          store.set(key, { token, expireAtMs: now + Number(ttl) * 1000 })
          return 'acquired'
        }
        if (script.includes('PEXPIREAT')) {
          const [token, targetMs] = args
          const e = store.get(key)
          if (!e) return 'vanished'
          if (e.token !== token) return 'conflict'
          if (e.expireAtMs >= Number(targetMs)) return 'kept' // never shorten
          e.expireAtMs = Number(targetMs)
          return 'extended'
        }
        // release: compare-and-delete
        const [token] = args
        const e = store.get(key)
        if (e && e.token === token) {
          store.delete(key)
          return 1
        }
        return 0
      }
      async get(key: string) {
        const e = store.get(key)
        if (!e) return null
        if (e.expireAtMs <= nowMs()) {
          store.delete(key)
          return null
        }
        return e.token
      }
      async quit() {
        /* no-op */
      }
    },
  }
})

type ReservationModule = typeof import('../src/reservation')

const DAY = 24 * 60 * 60
async function loadReservation(env: Record<string, string> = {}): Promise<ReservationModule> {
  vi.resetModules()
  vi.stubEnv('SCRATCH_BUCKET', 'scratch')
  vi.stubEnv('SCRATCH_OBJECT_TTL_SECONDS', String(3 * DAY))
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return import('../src/reservation')
}

const acme = { account: 'acme-co', product: 'acme' }
const rival = { account: 'rival-co', product: 'rival' }

function normalized(over: Partial<NormalizedEncodeRequest> = {}): NormalizedEncodeRequest {
  return {
    jobId: 'job1',
    caller: 'acme',
    contentType: 'image/jpeg',
    source: { bucket: 'scratch', key: 'uploads/acme-co/acme/u' },
    destination: { bucket: 'scratch', prefix: 'outputs/acme-co/acme/job1' },
    ...over,
  } as NormalizedEncodeRequest
}

beforeEach(() => {
  store.clear()
  clock.ms = null
})
afterEach(() => vi.unstubAllEnvs())

describe('reservationRunToken', () => {
  it('is stable for identical requests and differs for a different request', async () => {
    const r = await loadReservation()
    const a = r.reservationRunToken(acme, normalized())
    const b = r.reservationRunToken(acme, normalized()) // identical → same token (a legitimate retry)
    const c = r.reservationRunToken(acme, normalized({ source: { bucket: 'scratch', key: 'uploads/acme-co/acme/OTHER' } }))
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })

  it('differs across tenants for the same public jobId', async () => {
    const r = await loadReservation()
    expect(r.reservationRunToken(acme, normalized())).not.toBe(r.reservationRunToken(rival, normalized({ caller: 'rival' })))
  })

  // --- Canonicalize EFFECTIVE outputs (defaults applied) before hashing ---

  it('omitted outputs and the explicitly-spelled defaults hash to the SAME token (image)', async () => {
    const r = await loadReservation()
    const omitted = r.reservationRunToken(acme, normalized({ outputs: undefined }))
    const explicit = r.reservationRunToken(acme, normalized({ outputs: { image: { format: 'webp', maxWidth: 1080 } } }))
    const empty = r.reservationRunToken(acme, normalized({ outputs: { image: {} } as never }))
    expect(omitted).toBe(explicit)
    expect(omitted).toBe(empty)
  })

  it('an omitted default audio bitrate matches the explicit default (audio)', async () => {
    const r = await loadReservation()
    const audioReq = (over: Partial<NormalizedEncodeRequest>) =>
      normalized({ contentType: 'audio/mpeg', ...over })
    const omitted = r.reservationRunToken(acme, audioReq({ outputs: undefined }))
    const explicit = r.reservationRunToken(acme, audioReq({ outputs: { audio: { format: 'm4a', bitrate: '192k' } } }))
    expect(omitted).toBe(explicit)
  })

  it('a stray sub-output for the WRONG media kind does not change the token (image ignores video)', async () => {
    const r = await loadReservation()
    const plain = r.reservationRunToken(acme, normalized({ outputs: undefined }))
    const withStrayVideo = r.reservationRunToken(acme, normalized({ outputs: { video: { renditions: ['720p'] } } as never }))
    expect(plain).toBe(withStrayVideo)
  })

  it('omitted retainSource matches the explicit default true; false differs', async () => {
    const r = await loadReservation()
    const omitted = r.reservationRunToken(acme, normalized({ privacy: undefined }))
    const explicitTrue = r.reservationRunToken(acme, normalized({ privacy: { retainSource: true } }))
    const explicitFalse = r.reservationRunToken(acme, normalized({ privacy: { retainSource: false } }))
    expect(omitted).toBe(explicitTrue)
    expect(omitted).not.toBe(explicitFalse)
  })

  it('a DIFFERENT effective encode (maxWidth / format / renditions) yields a DIFFERENT token', async () => {
    const r = await loadReservation()
    const base = r.reservationRunToken(acme, normalized({ outputs: undefined }))
    const wider = r.reservationRunToken(acme, normalized({ outputs: { image: { maxWidth: 720 } } as never }))
    expect(base).not.toBe(wider)
    const vidAuto = r.reservationRunToken(acme, normalized({ contentType: 'video/mp4', outputs: undefined }))
    const vid720 = r.reservationRunToken(acme, normalized({ contentType: 'video/mp4', outputs: { video: { renditions: ['720p'] } } as never }))
    expect(vidAuto).not.toBe(vid720)
  })

  it('the canonical token is stable across a process restart (fresh module instance)', async () => {
    const first = (await loadReservation()).reservationRunToken(acme, normalized({ outputs: undefined }))
    const second = (await loadReservation()).reservationRunToken(acme, normalized({ outputs: { image: { format: 'webp', maxWidth: 1080 } } }))
    expect(first).toBe(second)
  })
})

describe('reservationTtlSeconds', () => {
  it('managed reservations outlive the snapshot (objectTtl + grace + allowance); non-managed = ~24h', async () => {
    const r = await loadReservation()
    const managed = r.reservationTtlSeconds(true)
    const nonManaged = r.reservationTtlSeconds(false)
    expect(nonManaged).toBe(DAY)
    // objectTtl(3d) + grace(1d) + completion allowance(6h) — must exceed the snapshot's objectTtl+grace.
    expect(managed).toBeGreaterThan(4 * DAY)
    expect(managed).toBe(3 * DAY + DAY + 6 * 60 * 60)
  })
})

describe('acquireReservation / releaseReservation', () => {
  it('a fresh acquire → acquired; the same token again → match; a different token → conflict', async () => {
    const r = await loadReservation()
    expect(await r.acquireReservation(acme, 'job1', 'tok-A', DAY)).toBe('acquired')
    expect(await r.acquireReservation(acme, 'job1', 'tok-A', DAY)).toBe('match') // legitimate retry
    expect(await r.acquireReservation(acme, 'job1', 'tok-B', DAY)).toBe('conflict') // different reuse → 409
  })

  it('exactly one of two DIFFERENT first-enqueues for the same jobId is accepted', async () => {
    const r = await loadReservation()
    const first = await r.acquireReservation(acme, 'job1', 'tok-A', DAY)
    const second = await r.acquireReservation(acme, 'job1', 'tok-B', DAY)
    expect([first, second].sort()).toEqual(['acquired', 'conflict'])
  })

  it('the same public jobId under another tenant is independent (allowed)', async () => {
    const r = await loadReservation()
    expect(await r.acquireReservation(acme, 'job1', 'tok-A', DAY)).toBe('acquired')
    expect(await r.acquireReservation(rival, 'job1', 'tok-R', DAY)).toBe('acquired')
  })

  it('release frees the reservation (only for the matching token); reuse is then allowed', async () => {
    const r = await loadReservation()
    await r.acquireReservation(acme, 'job1', 'tok-A', DAY)
    await r.releaseReservation(acme, 'job1', 'wrong-token') // no-op
    expect(await r.acquireReservation(acme, 'job1', 'tok-B', DAY)).toBe('conflict') // still held
    await r.releaseReservation(acme, 'job1', 'tok-A') // releases ours
    expect(await r.acquireReservation(acme, 'job1', 'tok-B', DAY)).toBe('acquired') // now free
  })

  it('readReservationToken returns the current holder token (for the poll-time consistency check)', async () => {
    const r = await loadReservation()
    await r.acquireReservation(acme, 'job1', 'tok-A', DAY)
    expect(await r.readReservationToken(acme, 'job1')).toBe('tok-A')
    expect(await r.readReservationToken(rival, 'job1')).toBeNull() // tenant-isolated key
  })
})

// --- Extend the reservation to the snapshot's absolute expiry so a late
// completion can't leave the snapshot outliving its reservation (a reuse window). ---
describe('extendReservationToAtLeast', () => {
  const BASE = Date.parse('2026-07-12T00:00:00.000Z')
  // Snapshot absolute expiry for a completion at `completedAtMs`: completion + objectTtl(3d) + grace(1d).
  const snapExpiry = (completedAtMs: number) => completedAtMs + (3 * DAY + DAY) * 1000

  it('a completion >6h after enqueue still finds the reservation and extends it to the snapshot boundary; reuse stays blocked for the FULL snapshot lifetime', async () => {
    const r = await loadReservation()
    clock.ms = BASE
    expect(await r.acquireReservation(acme, 'job1', 'tok-A', r.reservationTtlSeconds(true))).toBe('acquired')

    // Completes 7h later — beyond the 6h enqueue allowance, so without the extension the reservation
    // (BASE + 3d+1d+6h) would expire an hour BEFORE the snapshot (BASE+7h + 3d+1d).
    const completedAt = BASE + 7 * 3600 * 1000
    clock.ms = completedAt
    const target = snapExpiry(completedAt)
    expect(await r.extendReservationToAtLeast(acme, 'job1', 'tok-A', target)).toBe('extended')

    // Just before the snapshot boundary: a DIFFERENT run reusing the id still conflicts (id held).
    clock.ms = target - 1000
    expect(await r.acquireReservation(acme, 'job1', 'tok-B', DAY)).toBe('conflict')
    // After the snapshot boundary: the reservation has lapsed with the snapshot → reuse is free again.
    clock.ms = target + 1000
    expect(await r.acquireReservation(acme, 'job1', 'tok-B', DAY)).toBe('acquired')
  })

  it('does NOT extend a reservation owned by a different run (conflict) and leaves its expiry untouched', async () => {
    const r = await loadReservation()
    clock.ms = BASE
    await r.acquireReservation(acme, 'job1', 'tok-NEW', DAY) // a newer run owns the id
    expect(await r.extendReservationToAtLeast(acme, 'job1', 'tok-OLD', snapExpiry(BASE))).toBe('conflict')
    // The newer run's ~24h reservation is unchanged (not pushed out to the snapshot boundary).
    clock.ms = BASE + DAY * 1000 + 1000
    expect(await r.acquireReservation(acme, 'job1', 'tok-OTHER', DAY)).toBe('acquired')
  })

  it('returns vanished when the reservation key is gone', async () => {
    const r = await loadReservation()
    clock.ms = BASE
    expect(await r.extendReservationToAtLeast(acme, 'job1', 'tok-A', snapExpiry(BASE))).toBe('vanished')
  })

  it('KEEPS (never shortens) a reservation that already outlives the target', async () => {
    const r = await loadReservation()
    clock.ms = BASE
    await r.acquireReservation(acme, 'job1', 'tok-A', r.reservationTtlSeconds(true)) // long TTL
    // A target EARLIER than the current expiry (e.g. a quick completion) must not shorten the key.
    const target = BASE + DAY * 1000 // far short of objectTtl+grace+allowance
    expect(await r.extendReservationToAtLeast(acme, 'job1', 'tok-A', target)).toBe('kept')
    clock.ms = target + 1000
    expect(await r.acquireReservation(acme, 'job1', 'tok-B', DAY)).toBe('conflict') // still held past target
  })

  it('a delayed retry re-extends to the SAME absolute boundary (idempotent)', async () => {
    const r = await loadReservation()
    clock.ms = BASE
    await r.acquireReservation(acme, 'job1', 'tok-A', r.reservationTtlSeconds(true))
    const completedAt = BASE + 7 * 3600 * 1000
    const target = snapExpiry(completedAt)
    clock.ms = completedAt
    expect(await r.extendReservationToAtLeast(acme, 'job1', 'tok-A', target)).toBe('extended')
    // A redelivery a bit later, same immutable target → already at the boundary → 'kept', no drift.
    clock.ms = completedAt + 60_000
    expect(await r.extendReservationToAtLeast(acme, 'job1', 'tok-A', target)).toBe('kept')
    clock.ms = target - 1000
    expect(await r.acquireReservation(acme, 'job1', 'tok-B', DAY)).toBe('conflict')
  })

  it('FAILED-record boundary: a reservation extended to the failed-retention window blocks reuse for that window', async () => {
    const r = await loadReservation()
    clock.ms = BASE
    await r.acquireReservation(acme, 'job1', 'tok-A', r.reservationTtlSeconds(true))
    const failedRetentionExpiry = BASE + 7 * DAY * 1000 // FAILED_SNAPSHOT_TTL_SECONDS from now
    expect(await r.extendReservationToAtLeast(acme, 'job1', 'tok-A', failedRetentionExpiry)).toBe('extended')
    clock.ms = failedRetentionExpiry - 1000
    expect(await r.acquireReservation(acme, 'job1', 'tok-B', DAY)).toBe('conflict')
    clock.ms = failedRetentionExpiry + 1000
    expect(await r.acquireReservation(acme, 'job1', 'tok-B', DAY)).toBe('acquired')
  })
})
