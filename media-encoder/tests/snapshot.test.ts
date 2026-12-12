/**
 * Durable managed-job snapshot. The polling authority for a terminal managed
 * job, independent of BullMQ cleanup. ioredis is mocked with an in-memory store (shared across module
 * reloads so a fresh import simulates a process restart / reconnect) and the SET args are captured so
 * the immutable-completion-time + TTL-capping behavior can be asserted exactly.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import type { Manifest } from '../src/contract'

const store = vi.hoisted(() => new Map<string, string>())
// Every SET, so a test can assert the EX ttl (relative-to-original-boundary, not a fresh duration).
const setLog = vi.hoisted(() => [] as { key: string; ttl: number; nx: boolean }[])

vi.mock('ioredis', () => ({
  default: class MockRedis {
    async set(key: string, val: string, _ex?: string, ttl?: number, nx?: string) {
      setLog.push({ key, ttl: ttl ?? -1, nx: nx === 'NX' })
      if (nx === 'NX' && store.has(key)) return null // first writer wins; no overwrite, no TTL reset
      store.set(key, val)
      return 'OK'
    }
    async get(key: string) {
      return store.has(key) ? store.get(key)! : null
    }
    async quit() {
      /* no-op */
    }
  },
}))

type SnapshotModule = typeof import('../src/snapshot')

const DAY = 24 * 60 * 60
const GRACE = 24 * 60 * 60 // SNAPSHOT_TTL_GRACE_SECONDS
async function loadSnapshot(env: Record<string, string> = {}): Promise<SnapshotModule> {
  vi.resetModules()
  vi.stubEnv('SCRATCH_BUCKET', 'scratch')
  vi.stubEnv('SCRATCH_OBJECT_TTL_SECONDS', String(3 * DAY))
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return import('../src/snapshot')
}

const acme = { account: 'acme-co', product: 'acme' }
const rival = { account: 'rival-co', product: 'rival' }
const manifest: Manifest = { type: 'image', primary: { path: 'outputs/acme-co/acme/j/image.webp' } }
const destination = { bucket: 'scratch', prefix: 'outputs/acme-co/acme/j' }
const nowIso = () => new Date().toISOString()

/** A managed terminal write with a completion time; defaults to "just completed". */
function baseInput(over: Record<string, unknown> = {}) {
  return {
    identity: acme,
    jobId: 'j',
    status: 'SUCCEEDED' as const,
    manifest,
    destination,
    managedCompletedAt: nowIso(),
    ...over,
  }
}

beforeEach(() => {
  store.clear()
  setLog.length = 0
})
afterEach(() => vi.unstubAllEnvs())

describe('writeManagedSnapshot / readManagedSnapshot', () => {
  it('round-trips a SUCCEEDED snapshot; managedExpiresAt = managedCompletedAt + objectTtl (NOT now)', async () => {
    const snap = await loadSnapshot()
    // A completion 1h in the past: managedExpiresAt must anchor to THAT, not the write's wall clock.
    const completedAt = new Date(Date.now() - 3600_000).toISOString()
    await snap.writeManagedSnapshot(baseInput({ managedCompletedAt: completedAt }))
    const read = await snap.readManagedSnapshot(acme, 'j')
    expect(read).toBeTruthy()
    expect(read!.managedExpiresAt).toBe(snap.managedExpiresAtFrom(completedAt))
    expect(Date.parse(read!.managedExpiresAt)).toBe(Date.parse(completedAt) + 3 * DAY * 1000)
  })

  it('round-trips a FAILED snapshot with a terminal error and a null manifest', async () => {
    const snap = await loadSnapshot()
    await snap.writeManagedSnapshot(baseInput({ status: 'FAILED', manifest: null, error: 'encode failed' }))
    expect(await snap.readManagedSnapshot(acme, 'j')).toMatchObject({ status: 'FAILED', manifest: null, error: 'encode failed' })
  })

  it('is idempotent (NX): a duplicate terminal write never moves managedExpiresAt or the record', async () => {
    const snap = await loadSnapshot()
    const completedAt = nowIso()
    await snap.writeManagedSnapshot(baseInput({ managedCompletedAt: completedAt }))
    const first = await snap.readManagedSnapshot(acme, 'j')
    // A later, DIFFERENT completion time for the same job must NOT overwrite the first record.
    await snap.writeManagedSnapshot(baseInput({ status: 'FAILED', manifest: null, managedCompletedAt: new Date(Date.now() + 5000).toISOString() }))
    const second = await snap.readManagedSnapshot(acme, 'j')
    expect(second).toEqual(first)
    expect(second!.managedExpiresAt).toBe(first!.managedExpiresAt)
  })

  it('caps the Redis TTL to the ORIGINAL boundary + grace — a delayed retry does not reset a full duration', async () => {
    const snap = await loadSnapshot()
    // Fresh completion: TTL ≈ objectTtl + grace.
    await snap.writeManagedSnapshot(baseInput({ managedCompletedAt: nowIso() }))
    const freshTtl = setLog.at(-1)!.ttl
    expect(freshTtl).toBeGreaterThan(3 * DAY + GRACE - 5)
    expect(freshTtl).toBeLessThanOrEqual(3 * DAY + GRACE)

    // A completion 2 days ago (still within the 3-day lifetime): the record must expire at the SAME
    // absolute boundary, so TTL ≈ (3d − 2d) + grace = ~(1 day + grace) — NOT reset to a fresh window.
    store.clear()
    await snap.writeManagedSnapshot(baseInput({ managedCompletedAt: new Date(Date.now() - 2 * DAY * 1000).toISOString() }))
    const delayedTtl = setLog.at(-1)!.ttl
    expect(delayedTtl).toBeLessThan(freshTtl)
    expect(delayedTtl).toBeGreaterThan(DAY + GRACE - 5)
    expect(delayedTtl).toBeLessThanOrEqual(DAY + GRACE)
  })

  it('an already-EXHAUSTED delayed SUCCESS retry throws ManagedLifetimeExhaustedError and writes nothing', async () => {
    const snap = await loadSnapshot()
    // Completed 4 days ago with a 3-day lifetime → already past managedExpiresAt.
    const completedAt = new Date(Date.now() - 4 * DAY * 1000).toISOString()
    await expect(snap.writeManagedSnapshot(baseInput({ managedCompletedAt: completedAt }))).rejects.toBeInstanceOf(
      snap.ManagedLifetimeExhaustedError
    )
    expect(store.size).toBe(0) // no live-looking record published
    expect(setLog).toHaveLength(0) // never even attempted the SET
  })

  it('persists + reads back the runToken', async () => {
    const snap = await loadSnapshot()
    await snap.writeManagedSnapshot(baseInput({ runToken: 'run-token-abc' }))
    expect((await snap.readManagedSnapshot(acme, 'j'))?.runToken).toBe('run-token-abc')
  })

  it('returns the ABSOLUTE Redis expiry ms so the worker can align the reservation', async () => {
    const snap = await loadSnapshot()
    // SUCCEEDED: boundary = completion + objectTtl + grace, anchored to the immutable completion time.
    const completedAt = new Date(Date.now() - 3600_000).toISOString()
    const successExpiry = await snap.writeManagedSnapshot(baseInput({ managedCompletedAt: completedAt }))
    expect(successExpiry).toBe(Date.parse(completedAt) + (3 * DAY + GRACE) * 1000)
    expect(successExpiry).toBe(Date.parse(snap.managedExpiresAtFrom(completedAt)) + GRACE * 1000)

    // FAILED: boundary = the failed-retention window (~7d) from now (no outputs to anchor to).
    store.clear()
    const before = Date.now()
    const failedExpiry = await snap.writeManagedSnapshot(baseInput({ status: 'FAILED', manifest: null, error: 'x', managedCompletedAt: new Date().toISOString() }))
    expect(failedExpiry).toBeGreaterThanOrEqual(before + 7 * DAY * 1000)
    expect(failedExpiry).toBeLessThanOrEqual(Date.now() + 7 * DAY * 1000)
  })

  it('FAILED snapshot: 7-day retention, no exhaustion check', async () => {
    const snap = await loadSnapshot()
    // A FAILED completion long in the past must NOT throw (no outputs to exhaust) and is retained ~7d.
    const completedAt = new Date(Date.now() - 10 * DAY * 1000).toISOString()
    await snap.writeManagedSnapshot(baseInput({ status: 'FAILED', manifest: null, error: 'encode failed', managedCompletedAt: completedAt }))
    expect((await snap.readManagedSnapshot(acme, 'j'))?.status).toBe('FAILED')
    expect(setLog.at(-1)!.ttl).toBe(7 * DAY) // failure-metadata retention, not objectTtl+grace
  })

  it('survives a process restart / reconnect: a fresh module instance reads the same record', async () => {
    const completedAt = nowIso()
    const writer = await loadSnapshot()
    await writer.writeManagedSnapshot(baseInput({ managedCompletedAt: completedAt }))
    const reader = await loadSnapshot()
    const read = await reader.readManagedSnapshot(acme, 'j')
    expect(read?.status).toBe('SUCCEEDED')
    expect(read?.managedExpiresAt).toBe(reader.managedExpiresAtFrom(completedAt)) // completion time preserved
  })

  it('is tenant-isolated: another tenant polling the same jobId reads nothing', async () => {
    const snap = await loadSnapshot()
    await snap.writeManagedSnapshot(baseInput())
    expect(await snap.readManagedSnapshot(rival, 'j')).toBeNull()
  })

  it('tolerates an unparseable stored value (returns null, never throws)', async () => {
    const snap = await loadSnapshot()
    store.set('mes:managed:acme-co/acme/j', 'not json{{{')
    expect(await snap.readManagedSnapshot(acme, 'j')).toBeNull()
  })

  it('ignores a foreign / version-mismatched / cross-tenant record (returns null)', async () => {
    const snap = await loadSnapshot()
    store.set('mes:managed:acme-co/acme/v', JSON.stringify({ v: 999, status: 'SUCCEEDED', managedExpiresAt: 'x', destination, account: 'acme-co', product: 'acme' }))
    expect(await snap.readManagedSnapshot(acme, 'v')).toBeNull()
    store.set('mes:managed:acme-co/acme/t', JSON.stringify({ v: 1, status: 'SUCCEEDED', managedExpiresAt: nowIso(), destination, account: 'someone', product: 'else' }))
    expect(await snap.readManagedSnapshot(acme, 't')).toBeNull()
  })
})
