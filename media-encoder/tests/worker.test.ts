/**
 * Worker unit tests:
 *  - the polling-first callback skip (no callback → no delivery), and
 *  - the callback-secret contract: the worker BOOTS without a signing secret; a
 *    no-callback job needs none; a callback-bearing job in a secretless worker fails CLOSED
 *    (never sends unsigned); with a secret, delivery is unchanged.
 * Redis (queue) + BullMQ Worker + the HTTP callback are mocked, so this needs no infrastructure.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const sendCallback = vi.hoisted(() => vi.fn())
// writeManagedSnapshot now RETURNS the snapshot's absolute Redis expiry (ms) so the
// worker can align the reservation to it. A stable sentinel value lets tests assert the threading.
const SNAP_EXPIRY_MS = 1_800_000_000_000
const writeManagedSnapshot = vi.hoisted(() => vi.fn(async () => 1_800_000_000_000))
const extendReservationToAtLeast = vi.hoisted(() =>
  vi.fn(async () => 'extended' as 'extended' | 'kept' | 'conflict' | 'vanished')
)
const selectEncoder = vi.hoisted(() => vi.fn())

vi.mock('../src/callback', () => ({
  sendCallback,
  CallbackRejectedError: class CallbackRejectedError extends Error {},
  CallbackBlockedError: class CallbackBlockedError extends Error {},
}))
// queue.ts opens a Redis producer connection at import; BullMQ's Worker connects too. Stub both.
// encodeQueueCounts is imported by the idle-sleep loop. Stubbed idle so nothing here can start
// one — these tests set no WORKER_IDLE_STOP_MS, so the loop is disabled anyway.
vi.mock('../src/queue', () => ({
  createWorkerConnection: () => ({}),
  encodeQueueCounts: async () => ({ waiting: 0, active: 0, delayed: 0, paused: 0 }),
}))
vi.mock('../src/flyMachines', () => ({ stopSelf: async () => false, startWorkerMachines: async () => ({ skipped: true, started: 0, alreadyLive: 0 }) }))
vi.mock('../src/snapshot', () => ({ writeManagedSnapshot }))
vi.mock('../src/reservation', () => ({ extendReservationToAtLeast }))
vi.mock('../src/encoders', () => ({ selectEncoder }))
vi.mock('bullmq', () => ({
  Worker: class {
    on() {
      return this
    }
    close() {
      return Promise.resolve()
    }
  },
  Job: class {},
}))

import { CallbackBlockedError } from '../src/callback'
import type { EncodeJobData } from '../src/queue'
import type { Manifest } from '../src/contract'

type WorkerModule = typeof import('../src/worker')

/** Fresh import with env applied (config reads callbackSecret at import). */
async function loadWorker(env: Record<string, string> = {}): Promise<WorkerModule> {
  vi.resetModules()
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return import('../src/worker')
}

const manifest: Manifest = { type: 'image', primary: { path: 'outputs/acme/acme/j/image.webp' } }

function job(overrides: Partial<EncodeJobData> = {}): EncodeJobData {
  return {
    jobId: 'j',
    caller: 'acme',
    contentType: 'image/jpeg',
    source: { bucket: 'scratch', key: 'uploads/acme/acme/u' },
    destination: { bucket: 'scratch', prefix: 'outputs/acme/acme/j' },
    ...overrides,
  } as EncodeJobData
}

beforeEach(() => {
  sendCallback.mockReset()
  writeManagedSnapshot.mockReset().mockResolvedValue(SNAP_EXPIRY_MS)
  extendReservationToAtLeast.mockReset().mockResolvedValue('extended')
  selectEncoder.mockReset().mockReturnValue({ encode: async () => ({ manifest, inputBytes: 1, outputBytes: 2 }) })
})
afterEach(() => vi.unstubAllEnvs())

/** A BullMQ Job-like for driving processJob directly. */
function fakeJob(data: EncodeJobData) {
  return { id: `enc/${data.jobId}`, data, attemptsMade: 1, updateData: vi.fn(async () => {}) } as never
}

describe('processJob — re-authorizes buckets against CURRENT grants', () => {
  // A NON-scratch job carrying stamped attribution. The default job() is scratch/scratch, which is
  // grant-exempt; these need real buckets to exercise the grant re-check.
  const nonScratch = (over: Partial<EncodeJobData> = {}) =>
    job({
      source: { bucket: 'uploads', key: 'k.jpg' },
      destination: { bucket: 'public', prefix: 'p' },
      attribution: { account: 'acme', product: 'acme' },
      ...over,
    })

  it('DENIES a queued job the newly-enabled policy no longer permits — before any S3/encode work', async () => {
    // The rollout attack: enqueued while grants were unset, processed after BUCKET_GRANTS was set
    // to grant only another account. The worker must refuse it, and never reach the encoder.
    const { processJob } = await loadWorker({
      BUCKET_GRANTS: '[{"account":"victim","source":[{"bucket":"uploads"}]}]',
    })
    await expect(processJob(fakeJob(nonScratch()))).rejects.toThrow(/bucket grant denied/)
    expect(selectEncoder).not.toHaveBeenCalled()
  })

  it('DENIES under an explicit deny-all "[]" policy', async () => {
    const { processJob } = await loadWorker({ BUCKET_GRANTS: '[]' })
    await expect(processJob(fakeJob(nonScratch()))).rejects.toThrow(/bucket grant denied/)
    expect(selectEncoder).not.toHaveBeenCalled()
  })

  it('ALLOWS a job the current grants permit', async () => {
    const { processJob } = await loadWorker({
      BUCKET_GRANTS: '[{"account":"acme","source":[{"bucket":"uploads"}],"destination":[{"bucket":"public"}]}]',
    })
    await expect(processJob(fakeJob(nonScratch()))).resolves.toEqual(manifest)
  })

  it('DENIES an opaque ".."-containing source key at worker revalidation too (matched literally)', async () => {
    // Same denial as at enqueue: the key "other/../acme/secret.jpg" does not literally start with
    // the granted "acme" prefix, so the worker refuses it before the encoder — no S3 access.
    const { processJob } = await loadWorker({
      BUCKET_GRANTS:
        '[{"account":"acme","source":[{"bucket":"uploads","prefix":"acme"}],"destination":[{"bucket":"public"}]}]',
    })
    const job = nonScratch({ source: { bucket: 'uploads', key: 'other/../acme/secret.jpg' } })
    await expect(processJob(fakeJob(job))).rejects.toThrow(/bucket grant denied/)
    expect(selectEncoder).not.toHaveBeenCalled()
  })

  it('does NOT gate when BUCKET_GRANTS is unset (backwards compatible)', async () => {
    const { processJob } = await loadWorker()
    await expect(processJob(fakeJob(nonScratch()))).resolves.toEqual(manifest)
  })

  it('leaves a managed scratch job untouched even under deny-all (scratch is grant-exempt)', async () => {
    // SCRATCH_BUCKET must be set for the default job()'s 'scratch' bucket to be recognized as
    // scratch (isScratchBucket reads config.scratch.bucket), mirroring production.
    const { processJob } = await loadWorker({ BUCKET_GRANTS: '[]', SCRATCH_BUCKET: 'scratch' })
    await expect(
      processJob(fakeJob(job({ attribution: { account: 'acme', product: 'acme' } })))
    ).resolves.toEqual(manifest)
  })
})

describe('processJob — re-checks managed-namespace ownership against CURRENT config', () => {
  // The TOCTOU the grant re-check alone missed: a job is enqueued naming an ORDINARY allowlisted
  // bucket (so at enqueue the grant check runs and ownership is a no-op); that bucket is LATER
  // redesignated SCRATCH_BUCKET (a deploy / operator edit). At the worker the scratch side is
  // grant-EXEMPT (passed null), so the tenant-namespace fence is now the ONLY thing standing between
  // the job and an out-of-tenant read/write in the shared scratch bucket. Grants are OFF (unset) in
  // these cases on purpose — proving it is ownership, not grants, that stops the escape.
  const attacker = { account: 'attacker', product: 'app' }

  it("DENIES a destination now under the scratch bucket but OUTSIDE the caller's outputs/ namespace — before any S3/encode", async () => {
    const { processJob } = await loadWorker({ SCRATCH_BUCKET: 'shared-scratch' })
    const j = job({
      attribution: attacker,
      source: { bucket: 'ext-in', key: 'in.mp4' }, // non-scratch: grant-exempt with grants off
      destination: { bucket: 'shared-scratch', prefix: 'outputs/victim/app/evil' }, // another tenant's prefix
    })
    await expect(processJob(fakeJob(j))).rejects.toThrow(/managed ownership denied \(destination\)/)
    expect(selectEncoder).not.toHaveBeenCalled()
  })

  it("DENIES a source now under the scratch bucket but OUTSIDE the caller's uploads/ namespace", async () => {
    const { processJob } = await loadWorker({ SCRATCH_BUCKET: 'shared-scratch' })
    const j = job({
      attribution: attacker,
      source: { bucket: 'shared-scratch', key: 'uploads/victim/app/secret.mp4' }, // another tenant's upload
      destination: { bucket: 'ext-out', prefix: 'p' },
    })
    await expect(processJob(fakeJob(j))).rejects.toThrow(/managed ownership denied \(source\)/)
    expect(selectEncoder).not.toHaveBeenCalled()
  })

  it('ALLOWS the SAME now-scratch bucket when the key IS within the caller\'s own namespace (tenant-scoped, not a blanket deny)', async () => {
    const { processJob } = await loadWorker({ SCRATCH_BUCKET: 'shared-scratch' })
    const j = job({
      attribution: attacker,
      source: { bucket: 'shared-scratch', key: 'uploads/attacker/app/mine.mp4' },
      destination: { bucket: 'shared-scratch', prefix: 'outputs/attacker/app/job' },
    })
    await expect(processJob(fakeJob(j))).resolves.toEqual(manifest)
  })

  it('is a no-op for a wholly non-scratch job (production byte-identical)', async () => {
    // No SCRATCH_BUCKET → nothing is scratch → ownership is a pure no-op; only grants (unset) apply.
    const { processJob } = await loadWorker()
    const j = job({
      attribution: attacker,
      source: { bucket: 'ext-in', key: 'anything/at/all.mp4' },
      destination: { bucket: 'ext-out', prefix: 'literally/anywhere' },
    })
    await expect(processJob(fakeJob(j))).resolves.toEqual(manifest)
  })
})

describe('startWorker — no hard callback-secret requirement', () => {
  it('BOOTS without a callback secret (polling-only deployment)', async () => {
    const { startWorker } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: '' })
    expect(() => startWorker()).not.toThrow()
  })
})

describe('fireCallback', () => {
  it('does NOT deliver when the request has no callback (needs no secret)', async () => {
    const { fireCallback } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: '' })
    await fireCallback(job({ callback: undefined }), 'SUCCEEDED', null, manifest)
    expect(sendCallback).not.toHaveBeenCalled()
  })

  it('delivers to callback.url when a callback AND a secret are present (unchanged production path)', async () => {
    const { fireCallback } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 'the-secret' })
    await fireCallback(job({ callback: { url: 'https://example.com/hook' } }), 'SUCCEEDED', null, manifest)
    expect(sendCallback).toHaveBeenCalledTimes(1)
    expect(sendCallback.mock.calls[0][0]).toBe('https://example.com/hook')
  })

  it('FAILS CLOSED for a callback-bearing job when the secret is absent — never sends unsigned', async () => {
    const { fireCallback } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: '' })
    await expect(
      fireCallback(job({ callback: { url: 'https://example.com/hook' } }), 'SUCCEEDED', null, manifest)
    ).rejects.toThrow(/not configured/)
    expect(sendCallback).not.toHaveBeenCalled()
  })
})

describe('resolveManagedCompletedAt — decision order', () => {
  it('uses the persisted managedCompletedAt when present', async () => {
    const { resolveManagedCompletedAt } = await loadWorker()
    expect(resolveManagedCompletedAt({ managedCompletedAt: 'T-persisted' } as never, { finishedOn: 123 })).toBe('T-persisted')
  })
  it('falls back to BullMQ finishedOn when managedCompletedAt is absent', async () => {
    const { resolveManagedCompletedAt } = await loadWorker()
    const finishedOn = Date.UTC(2026, 6, 10)
    expect(resolveManagedCompletedAt({} as never, { finishedOn })).toBe(new Date(finishedOn).toISOString())
  })
  it('returns null when neither exists — caller must fail deliberately (never retry wall time)', async () => {
    const { resolveManagedCompletedAt } = await loadWorker()
    expect(resolveManagedCompletedAt({} as never, { finishedOn: undefined })).toBeNull()
  })
})

describe('persistManagedSnapshot', () => {
  const managed = { managedDestination: true, attribution: { account: 'acme', product: 'acme' } } as const

  it('writes the durable snapshot for a managed job, threading completedAt + runToken', async () => {
    const { persistManagedSnapshot } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    await persistManagedSnapshot(job({ ...managed, runToken: 'rt-1' }), 'SUCCEEDED', manifest, null, '2026-07-12T00:00:00.000Z')
    expect(writeManagedSnapshot).toHaveBeenCalledWith({
      identity: { account: 'acme', product: 'acme' },
      jobId: 'j',
      status: 'SUCCEEDED',
      manifest,
      destination: { bucket: 'scratch', prefix: 'outputs/acme/acme/j' },
      managedCompletedAt: '2026-07-12T00:00:00.000Z',
      runToken: 'rt-1',
      error: null,
    })
  })

  it('THROWS (no snapshot) for a managed job with no trustworthy completion time', async () => {
    const { persistManagedSnapshot, ManagedCompletionTimestampMissingError } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    await expect(persistManagedSnapshot(job(managed), 'SUCCEEDED', manifest, null, null)).rejects.toBeInstanceOf(
      ManagedCompletionTimestampMissingError
    )
    expect(writeManagedSnapshot).not.toHaveBeenCalled()
  })

  it('is a no-op for a non-managed job (production byte-identical)', async () => {
    const { persistManagedSnapshot } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    await persistManagedSnapshot(job({ destination: { bucket: 'public', prefix: 'p' } }), 'SUCCEEDED', manifest, null, '2026-07-12T00:00:00.000Z')
    expect(writeManagedSnapshot).not.toHaveBeenCalled()
    expect(extendReservationToAtLeast).not.toHaveBeenCalled()
  })
})

describe('persistManagedSnapshot — reservation extension', () => {
  const managed = { managedDestination: true, attribution: { account: 'acme', product: 'acme' }, runToken: 'rt-1' } as const

  it('extends the matching reservation to the snapshot boundary the write returned', async () => {
    const { persistManagedSnapshot } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    await persistManagedSnapshot(job(managed), 'SUCCEEDED', manifest, null, '2026-07-12T00:00:00.000Z')
    expect(extendReservationToAtLeast).toHaveBeenCalledWith({ account: 'acme', product: 'acme' }, 'j', 'rt-1', SNAP_EXPIRY_MS)
  })

  it('FAILS publication when the reservation was lost (conflict) — throws, never publishes an orphaned snapshot', async () => {
    const { persistManagedSnapshot, ReservationOwnershipLostError } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    extendReservationToAtLeast.mockResolvedValue('conflict')
    await expect(persistManagedSnapshot(job(managed), 'SUCCEEDED', manifest, null, '2026-07-12T00:00:00.000Z')).rejects.toBeInstanceOf(
      ReservationOwnershipLostError
    )
  })

  it('FAILS publication when the reservation vanished', async () => {
    const { persistManagedSnapshot, ReservationOwnershipLostError } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    extendReservationToAtLeast.mockResolvedValue('vanished')
    await expect(persistManagedSnapshot(job(managed), 'SUCCEEDED', manifest, null, '2026-07-12T00:00:00.000Z')).rejects.toBeInstanceOf(
      ReservationOwnershipLostError
    )
  })

  it('does NOT extend when the job carries no run token (pre-round-5 managed job)', async () => {
    const { persistManagedSnapshot } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    await persistManagedSnapshot(job({ managedDestination: true, attribution: { account: 'acme', product: 'acme' } }), 'SUCCEEDED', manifest, null, '2026-07-12T00:00:00.000Z')
    expect(writeManagedSnapshot).toHaveBeenCalledTimes(1)
    expect(extendReservationToAtLeast).not.toHaveBeenCalled()
  })

  it('processJob: a lost reservation on publish fails the attempt and never delivers the callback', async () => {
    const { processJob } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    extendReservationToAtLeast.mockResolvedValue('vanished')
    await expect(
      processJob(fakeJob(job({ ...managed, callback: { url: 'https://example.com/hook' } })))
    ).rejects.toThrow(/reservation/)
    expect(sendCallback).not.toHaveBeenCalled() // never report a success we couldn't gate
  })
})

describe('processJob — immutable completion time', () => {
  const managed = { managedDestination: true, attribution: { account: 'acme', product: 'acme' }, callback: { url: 'https://example.com/hook' } } as const

  it('fixes managedCompletedAt ONCE (persisted in job data) on the first successful attempt', async () => {
    const { processJob } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    const j = fakeJob(job(managed))
    await processJob(j)
    // updateData persisted the fixed completion time…
    const persisted = (j.updateData as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(persisted.managedCompletedAt).toEqual(expect.any(String))
    // …and the snapshot write used exactly that value.
    expect(writeManagedSnapshot.mock.calls[0][0].managedCompletedAt).toBe(persisted.managedCompletedAt)
  })

  it('a redelivery reuses the ALREADY-fixed managedCompletedAt (never a fresh retry time)', async () => {
    const { processJob } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    const fixed = '2026-07-10T00:00:00.000Z'
    await processJob(fakeJob(job({ ...managed, manifest, managedCompletedAt: fixed }))) // redelivery
    expect(selectEncoder).not.toHaveBeenCalled()
    expect(writeManagedSnapshot.mock.calls[0][0].managedCompletedAt).toBe(fixed)
  })

  it('a retained managed SUCCESS with NO trustworthy completion time fails (no snapshot, no callback)', async () => {
    const { processJob } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    // Redelivery (manifest present) of a pre-round-4 job: no managedCompletedAt, and fakeJob has no
    // finishedOn while it's being re-processed → the decision order yields null → deliberate failure.
    await expect(processJob(fakeJob(job({ ...managed, manifest })))).rejects.toThrow(/completion timestamp/)
    expect(writeManagedSnapshot).not.toHaveBeenCalled()
    expect(sendCallback).not.toHaveBeenCalled()
  })
})

describe('processJob — success callback delivery outcomes', () => {
  const managed = { managedDestination: true, attribution: { account: 'acme', product: 'acme' }, callback: { url: 'https://example.com/hook' } } as const

  it('a BLOCKED success callback (SSRF guard refused the URL) completes the job WITHOUT retry', async () => {
    const { processJob } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    sendCallback.mockRejectedValue(new CallbackBlockedError('refusing to deliver callback: blocked address 10.0.0.5'))
    // The encode succeeded and the manifest is persisted; a refusal to POST to a non-public URL must
    // not fail the job (which would re-encode) — it is swallowed like a permanent caller rejection.
    const result = await processJob(fakeJob(job(managed)))
    expect(result).toBe(manifest)
    expect(sendCallback).toHaveBeenCalledTimes(1)
  })

  it('a RETRYABLE callback error still fails the attempt so BullMQ re-delivers', async () => {
    const { processJob } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 's' })
    sendCallback.mockRejectedValue(new Error('network boom'))
    await expect(processJob(fakeJob(job(managed)))).rejects.toThrow(/network boom/)
  })
})

describe('processJob — durable snapshot precedes terminal success', () => {
  const managed = {
    managedDestination: true,
    attribution: { account: 'acme', product: 'acme' },
    callback: { url: 'https://example.com/hook' },
  } as const

  it('persists the managed snapshot BEFORE the callback fires (success path)', async () => {
    const { processJob } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 'the-secret' })
    await processJob(fakeJob(job(managed)))
    expect(writeManagedSnapshot).toHaveBeenCalledTimes(1)
    expect(writeManagedSnapshot.mock.calls[0][0]).toMatchObject({ status: 'SUCCEEDED', jobId: 'j' })
    expect(sendCallback).toHaveBeenCalledTimes(1)
    // The snapshot must exist before terminal success is externally observable (the callback).
    expect(writeManagedSnapshot.mock.invocationCallOrder[0]).toBeLessThan(
      sendCallback.mock.invocationCallOrder[0]
    )
  })

  it('a snapshot-write failure THROWS (BullMQ retries) and the callback is NOT delivered', async () => {
    const { processJob } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 'the-secret' })
    writeManagedSnapshot.mockRejectedValueOnce(new Error('redis down'))
    await expect(processJob(fakeJob(job(managed)))).rejects.toThrow(/redis down/)
    expect(sendCallback).not.toHaveBeenCalled() // never report a success we couldn't durably record
  })

  it('the redelivery fast path re-asserts the snapshot and skips re-encoding', async () => {
    const { processJob } = await loadWorker({ MEDIA_ENCODING_CALLBACK_SECRET: 'the-secret' })
    // A round-4+ redelivery carries the fixed managedCompletedAt persisted on the first attempt.
    await processJob(fakeJob(job({ ...managed, manifest, managedCompletedAt: '2026-07-10T00:00:00.000Z' })))
    expect(selectEncoder).not.toHaveBeenCalled()
    expect(writeManagedSnapshot).toHaveBeenCalledTimes(1)
    expect(sendCallback).toHaveBeenCalledTimes(1)
  })
})

describe('scratch boot sweep — leaked job dirs from a hard-killed run are cleared at startWorker', () => {
  const NAMESPACE = 'media-encoding-scratch'

  it('sweeps ONLY inside the service-owned namespace dir, and only real 32-hex dirs there', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, existsSync, readdirSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const root = mkdtempSync(join(tmpdir(), 'scratch-sweep-'))
    const ns = join(root, NAMESPACE)
    // Two leaked per-job dirs under the NAMESPACE (the exact shape processJob creates)...
    const jobDir = 'a'.repeat(32)
    const jobDir2 = '0123456789abcdef0123456789abcdef'
    mkdirSync(join(ns, jobDir), { recursive: true })
    writeFileSync(join(ns, jobDir, 'source.mp4'), 'x')
    mkdirSync(join(ns, jobDir2), { recursive: true })
    // ...bystanders INSIDE the namespace that still must survive (name shape,
    // file-vs-dir, symlink)...
    writeFileSync(join(ns, 'stray-file'), 'x')
    const hexFile = 'f'.repeat(32)
    writeFileSync(join(ns, hexFile), 'x') // 32-hex but a FILE — not ours
    mkdirSync(join(ns, 'linktarget'), { recursive: true })
    writeFileSync(join(ns, 'linktarget', 'precious'), 'x')
    const hexLink = 'e'.repeat(32)
    symlinkSync(join(ns, 'linktarget'), join(ns, hexLink)) // 32-hex SYMLINK — not ours
    // ...and the round-3 case: SCRATCH_DIR misconfigured to a SHARED dir. A 32-hex REAL directory
    // at its top level (another tool's content-addressed data, another worker's scratch under a
    // different namespace) is OUTSIDE our namespace and must be untouched — name shape is not
    // provenance; the namespace dir we created is.
    const foreignHexDir = 'd'.repeat(32)
    mkdirSync(join(root, foreignHexDir), { recursive: true })
    writeFileSync(join(root, foreignHexDir, 'in-flight.bin'), 'x')

    const { startWorker } = await loadWorker({ SCRATCH_DIR: root, MEDIA_ENCODING_CALLBACK_SECRET: '' })
    expect(() => startWorker()).not.toThrow()

    // Outside the namespace: everything survives, including the 32-hex real dir.
    expect(readdirSync(root).sort()).toEqual([NAMESPACE, foreignHexDir].sort())
    expect(existsSync(join(root, foreignHexDir, 'in-flight.bin'))).toBe(true)
    // Inside the namespace: leaked job dirs gone, bystanders intact.
    expect(readdirSync(ns).sort()).toEqual(['stray-file', hexFile, hexLink, 'linktarget'].sort())
    expect(existsSync(join(ns, 'linktarget', 'precious'))).toBe(true) // symlink target untouched
  })

  it('processJob creates its scratch under the namespace (the provenance the sweep relies on)', async () => {
    const { readdirSync, existsSync } = await import('node:fs')
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const root = mkdtempSync(join(tmpdir(), 'scratch-ns-'))
    const mod = await loadWorker({ SCRATCH_DIR: root, MEDIA_ENCODING_CALLBACK_SECRET: '' })
    await expect(mod.processJob(fakeJob(job()))).resolves.toEqual(manifest)
    // The job ran (and cleaned itself), so the namespace dir now exists and is empty — proving
    // job dirs live under it, not at SCRATCH_DIR's top level.
    expect(existsSync(join(root, NAMESPACE))).toBe(true)
    expect(readdirSync(join(root, NAMESPACE))).toEqual([])
    expect(readdirSync(root)).toEqual([NAMESPACE])
  })

  it('boots cleanly when the namespace does not exist yet (first boot)', async () => {
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const root = join(tmpdir(), `scratch-sweep-missing-${process.pid}`)
    const { startWorker, sweepScratchRoot, scratchJobsRoot } = await loadWorker({
      SCRATCH_DIR: root,
      MEDIA_ENCODING_CALLBACK_SECRET: '',
    })
    expect(scratchJobsRoot()).toBe(join(root, NAMESPACE))
    expect(sweepScratchRoot(scratchJobsRoot())).toBe(0)
    expect(() => startWorker()).not.toThrow()
  })

  it('refuses a namespace planted as a SYMLINK — never sweeps through it into a foreign tree', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, existsSync, lstatSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const root = mkdtempSync(join(tmpdir(), 'scratch-symlink-'))
    // A co-tenant's tree, containing a 32-hex REAL dir our sweep would match by shape alone...
    const foreign = mkdtempSync(join(tmpdir(), 'scratch-foreign-'))
    const victim = 'b'.repeat(32)
    mkdirSync(join(foreign, victim), { recursive: true })
    writeFileSync(join(foreign, victim, 'precious'), 'x')
    // ...reachable ONLY because the namespace itself is a symlink to that tree.
    symlinkSync(foreign, join(root, NAMESPACE))

    const { startWorker, sweepScratchRoot, scratchJobsRoot } = await loadWorker({
      SCRATCH_DIR: root,
      MEDIA_ENCODING_CALLBACK_SECRET: '',
    })
    // The sweep refuses a symlinked root outright — it never readdir/rm's through it...
    expect(sweepScratchRoot(scratchJobsRoot())).toBe(0)
    // ...and the boot path FAILS CLOSED rather than starting the worker to write through it, so
    // processJob never traverses the symlink into the foreign tree.
    expect(() => startWorker()).toThrow(/service-owned directory/)
    // The foreign victim is untouched and the symlink is left as-is (refused, not adopted).
    expect(existsSync(join(foreign, victim, 'precious'))).toBe(true)
    expect(lstatSync(join(root, NAMESPACE)).isSymbolicLink()).toBe(true)
  })

  it('establishes ownership on first boot: creates the namespace as a real, non-symlink dir', async () => {
    const { mkdtempSync, lstatSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const root = mkdtempSync(join(tmpdir(), 'scratch-firstboot-'))
    const { startWorker, scratchJobsRoot } = await loadWorker({
      SCRATCH_DIR: root,
      MEDIA_ENCODING_CALLBACK_SECRET: '',
    })
    expect(() => startWorker()).not.toThrow()
    const st = lstatSync(scratchJobsRoot())
    expect(st.isDirectory()).toBe(true)
    expect(st.isSymbolicLink()).toBe(false)
  })
})
