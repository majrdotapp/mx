/**
 * Scratch readiness gate. `ensureScratchReady(caps)` runs the cheap static
 * checks FIRST, then an active capability probe for exactly `caps`, behind a per-capability-set
 * single-flight cache with a monotonic generation guard. The storage layer is
 * mocked, so this exercises ordering, per-set caching, coalescing, invalidation, and the generation
 * guard with no infrastructure.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import type { ScratchCapability } from '../src/storage'

const probeScratchStorage = vi.hoisted(() => vi.fn())
const headScratchSource = vi.hoisted(() => vi.fn(async () => 'readable' as 'readable' | 'not_found' | 'denied'))
vi.mock('../src/storage', () => ({
  probeScratchStorage,
  headScratchSource,
  // Unused by the readiness gate, present so the import resolves.
  listManagedObjects: vi.fn(),
  presignManagedGet: vi.fn(),
  getManagedObjectText: vi.fn(),
  presignPut: vi.fn(),
}))

type ScratchModule = typeof import('../src/scratch')
const FULL: ScratchCapability[] = ['PUT', 'GET', 'LIST', 'DELETE']

/** Fresh import (config + the module's readiness cache reset). Defaults: scratch configured and
 *  allowlisted for both source + destination, valid TTLs → static readiness passes. */
async function loadScratch(env: Record<string, string> = {}): Promise<ScratchModule> {
  vi.resetModules()
  vi.stubEnv('SCRATCH_BUCKET', 'scratch')
  vi.stubEnv('ALLOWED_SOURCE_BUCKETS', 'scratch')
  vi.stubEnv('ALLOWED_DESTINATION_BUCKETS', 'scratch')
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return import('../src/scratch')
}

beforeEach(() => {
  probeScratchStorage.mockReset()
  headScratchSource.mockReset().mockResolvedValue('readable')
})
afterEach(() => vi.unstubAllEnvs())

describe('ensureScratchReady — static checks first', () => {
  it('short-circuits on a static failure WITHOUT running the active probe', async () => {
    const scratch = await loadScratch({ SCRATCH_BUCKET: '' })
    expect(await scratch.ensureScratchReady(FULL)).toEqual({ ready: false, reason: 'scratch_bucket_unset' })
    expect(probeScratchStorage).not.toHaveBeenCalled()
  })

  it('static passes → runs the probe for the requested caps; probe success → ready', async () => {
    const scratch = await loadScratch()
    probeScratchStorage.mockResolvedValue({ ok: true })
    expect(await scratch.ensureScratchReady(FULL)).toEqual({ ready: true })
    expect(probeScratchStorage).toHaveBeenCalledWith('scratch', FULL)
  })

})

describe('ensureScratchSourceReadable — hybrid scratch source', () => {
  const source = { bucket: 'scratch', key: 'uploads/acme/acme/u' }

  it('retainSource=true: HEADs the real source (readable) → ready; no DELETE capability probe, no LIST', async () => {
    const scratch = await loadScratch()
    expect(await scratch.ensureScratchSourceReadable(source, { retainSource: true })).toEqual({ ready: true })
    expect(headScratchSource).toHaveBeenCalledWith('scratch', 'uploads/acme/acme/u')
    expect(probeScratchStorage).not.toHaveBeenCalled() // GET proven by the HEAD, no LIST/DELETE needed
  })

  it('retainSource=false: proves GET (HEAD) AND DELETE capability (probe DELETE only)', async () => {
    const scratch = await loadScratch()
    probeScratchStorage.mockResolvedValue({ ok: true })
    expect(await scratch.ensureScratchSourceReadable(source, { retainSource: false })).toEqual({ ready: true })
    expect(headScratchSource).toHaveBeenCalledTimes(1)
    expect(probeScratchStorage).toHaveBeenCalledWith('scratch', ['DELETE'])
  })

  it('a MISSING source → { ready:false, source_not_found } (caller-actionable), no DELETE probe', async () => {
    const scratch = await loadScratch()
    headScratchSource.mockResolvedValue('not_found')
    expect(await scratch.ensureScratchSourceReadable(source, { retainSource: false })).toEqual({
      ready: false,
      reason: 'source_not_found',
      sourceMissing: true,
    })
    expect(probeScratchStorage).not.toHaveBeenCalled()
  })

  it('a DENIED head → { ready:false, probe_get_failed } (a 503 storage failure, not source-missing)', async () => {
    const scratch = await loadScratch()
    headScratchSource.mockResolvedValue('denied')
    expect(await scratch.ensureScratchSourceReadable(source, { retainSource: true })).toEqual({
      ready: false,
      reason: 'probe_get_failed',
    })
  })

  it('static failure short-circuits BEFORE any HEAD', async () => {
    const scratch = await loadScratch({ SCRATCH_BUCKET: '' })
    expect(await scratch.ensureScratchSourceReadable(source, { retainSource: true })).toEqual({
      ready: false,
      reason: 'scratch_bucket_unset',
    })
    expect(headScratchSource).not.toHaveBeenCalled()
  })

  it('retainSource=false with a denied DELETE capability → not ready (reason surfaced)', async () => {
    const scratch = await loadScratch()
    probeScratchStorage.mockResolvedValue({ ok: false, reason: 'delete_failed' })
    expect(await scratch.ensureScratchSourceReadable(source, { retainSource: false })).toEqual({
      ready: false,
      reason: 'probe_delete_failed',
    })
  })
})

describe('ensureScratchReady — active probe → 503 reasons', () => {
  for (const reason of ['put_failed', 'list_failed', 'get_failed', 'delete_failed', 'list_missing_sentinel', 'get_mismatch']) {
    it(`probe ${reason} → not ready (reason probe_${reason})`, async () => {
      const scratch = await loadScratch()
      probeScratchStorage.mockResolvedValue({ ok: false, reason })
      expect(await scratch.ensureScratchReady(FULL)).toEqual({ ready: false, reason: `probe_${reason}` })
    })
  }

  it('an unexpected probe result never leaks — fails closed with reason probe_error', async () => {
    const scratch = await loadScratch()
    probeScratchStorage.mockResolvedValue(undefined as unknown as { ok: true })
    expect(await scratch.ensureScratchReady(FULL)).toEqual({ ready: false, reason: 'probe_error' })
  })
})

describe('ensureScratchReady — bounded cache + coalescing', () => {
  it('caches a successful probe (second call does not re-probe)', async () => {
    const scratch = await loadScratch()
    probeScratchStorage.mockResolvedValue({ ok: true })
    await scratch.ensureScratchReady(FULL)
    await scratch.ensureScratchReady(FULL)
    expect(probeScratchStorage).toHaveBeenCalledTimes(1)
  })

  it('caches a failure briefly (an immediate re-check does not stampede the backend)', async () => {
    const scratch = await loadScratch()
    probeScratchStorage.mockResolvedValue({ ok: false, reason: 'put_failed' })
    await scratch.ensureScratchReady(FULL)
    await scratch.ensureScratchReady(FULL)
    expect(probeScratchStorage).toHaveBeenCalledTimes(1)
  })

  it('coalesces concurrent probes for the same caps into a single in-flight call', async () => {
    const scratch = await loadScratch()
    let resolveProbe!: (v: { ok: true }) => void
    probeScratchStorage.mockReturnValue(new Promise((r) => (resolveProbe = r)))
    const a = scratch.ensureScratchReady(FULL)
    const b = scratch.ensureScratchReady(FULL)
    resolveProbe({ ok: true })
    expect(await a).toEqual({ ready: true })
    expect(await b).toEqual({ ready: true })
    expect(probeScratchStorage).toHaveBeenCalledTimes(1)
  })

  it('invalidateScratchReadiness forces the next call to re-probe (recovery after a real failure)', async () => {
    const scratch = await loadScratch()
    probeScratchStorage.mockResolvedValue({ ok: true })
    await scratch.ensureScratchReady(FULL)
    scratch.invalidateScratchReadiness()
    await scratch.ensureScratchReady(FULL)
    expect(probeScratchStorage).toHaveBeenCalledTimes(2)
  })
})

describe('ensureScratchReady — capability-specific caching', () => {
  it('caches per capability set — a weaker cached set does not satisfy a stronger request', async () => {
    const scratch = await loadScratch()
    probeScratchStorage.mockResolvedValue({ ok: true })
    await scratch.ensureScratchReady(['GET']) // probe #1
    await scratch.ensureScratchReady(['GET']) // cache hit
    expect(probeScratchStorage).toHaveBeenCalledTimes(1)
    await scratch.ensureScratchReady(FULL) // stronger set → miss → probe #2 (upgrade re-probes)
    expect(probeScratchStorage).toHaveBeenCalledTimes(2)
    expect(probeScratchStorage).toHaveBeenNthCalledWith(1, 'scratch', ['GET'])
    expect(probeScratchStorage).toHaveBeenNthCalledWith(2, 'scratch', FULL)
  })

  it('order-independent capability keys hit the same cache entry', async () => {
    const scratch = await loadScratch()
    probeScratchStorage.mockResolvedValue({ ok: true })
    await scratch.ensureScratchReady(['GET', 'DELETE'])
    await scratch.ensureScratchReady(['DELETE', 'GET'])
    expect(probeScratchStorage).toHaveBeenCalledTimes(1)
  })
})

// --- A monotonic generation defeats an OLDER in-flight probe that finishes AFTER an
// invalidation, so a stale result can never repopulate the cache. Deterministic via deferred probes. ---

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}
type Probe = { ok: true } | { ok: false; reason: string }

describe('ensureScratchReady — generation guard against stale in-flight probes', () => {
  it('a slow probe that finishes AFTER invalidation does not repopulate the cache; a new probe runs', async () => {
    const scratch = await loadScratch()
    const a = deferred<Probe>()
    const b = deferred<Probe>()
    probeScratchStorage.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)

    const callA = scratch.ensureScratchReady(FULL)
    scratch.invalidateScratchReadiness()
    a.resolve({ ok: true })
    expect(await callA).toEqual({ ready: true })

    const callB = scratch.ensureScratchReady(FULL)
    b.resolve({ ok: false, reason: 'get_failed' })
    expect(await callB).toEqual({ ready: false, reason: 'probe_get_failed' })
    expect(probeScratchStorage).toHaveBeenCalledTimes(2)
  })

  it('a stale FAILED probe cannot overwrite a newer SUCCESS', async () => {
    const scratch = await loadScratch()
    const a = deferred<Probe>()
    const b = deferred<Probe>()
    probeScratchStorage.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)

    const callA = scratch.ensureScratchReady(FULL)
    scratch.invalidateScratchReadiness()
    const callB = scratch.ensureScratchReady(FULL)
    b.resolve({ ok: true })
    expect(await callB).toEqual({ ready: true })
    a.resolve({ ok: false, reason: 'put_failed' })
    await callA

    expect(await scratch.ensureScratchReady(FULL)).toEqual({ ready: true })
    expect(probeScratchStorage).toHaveBeenCalledTimes(2)
  })

  it('repeated invalidation leaves no stuck in-flight promise', async () => {
    const scratch = await loadScratch()
    const a = deferred<Probe>()
    probeScratchStorage.mockReturnValueOnce(a.promise).mockResolvedValue({ ok: true })

    const callA = scratch.ensureScratchReady(FULL)
    scratch.invalidateScratchReadiness()
    scratch.invalidateScratchReadiness()
    a.resolve({ ok: true })
    await callA

    expect(await scratch.ensureScratchReady(FULL)).toEqual({ ready: true })
    expect(probeScratchStorage).toHaveBeenCalledTimes(2)
  })
})
