/**
 * Worker process — drains the encode queue, runs the matching encoder, and fires a
 * signed callback. One SUCCEEDED callback on success; one FAILED callback only when
 * BullMQ has exhausted retries (transient encode errors are retried silently).
 *
 * Entry point for the Fly `worker` process group: `node dist/worker.js`.
 */

import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { rm, mkdir } from 'node:fs/promises'
import * as path from 'node:path'

import { Worker } from 'bullmq'
import type { Job } from 'bullmq'

import { UNSTAMPED_ATTRIBUTION } from './auth'
import { sendCallback, CallbackRejectedError, CallbackBlockedError } from './callback'
import { config, QUEUE_NAME } from './config'
import { readSelfState, stopSelf } from './flyMachines'
import type { CallbackPayload, Manifest } from './contract'
import { selectEncoder } from './encoders'
import { authorizeBuckets } from './grants'
import { logger, logEvent } from './logging'
import type { EncodeOutcome } from './metering'
import { accumulateMeasures, buildUsageEvent, postUsageEvent } from './metering'
import type { EncodeJobData } from './queue'
import {
  createWorkerConnection,
  encodeQueueCounts,
  markSleepIntent,
  sleepIntentHolds,
} from './queue'
import { extendReservationToAtLeast } from './reservation'
import { isScratchBucket, validateManagedOwnership } from './scratch'
import { initSentry, captureException } from './sentry'
import { analyticsId, initPosthog, captureUsage, shutdownPosthog } from './posthog'
import { writeManagedSnapshot } from './snapshot'

/** The queue's envelope: the wire request plus server-stamped `attribution` (metering identity,
 *  resolved from the credential at enqueue) and `manifest` once the encode succeeds (persisted
 *  via job.updateData so a callback-delivery retry re-delivers instead of re-encoding). */
type JobData = EncodeJobData

/**
 * Meter one terminal outcome into the platform ledger. Called exactly once per job: from the
 * 'completed' event (fires once per successful job, whether first-attempt or delivery-retry —
 * measures ride the persisted job data), or from the terminal branches of the 'failed'
 * handler. Always AFTER callback resolution; postUsageEvent never throws, so metering can
 * never fail or delay the work. Pre-stamping jobs (no stamped attribution) meter as
 * UNSTAMPED_ATTRIBUTION — the majr/majr identity every such pre-keys job was enqueued under.
 */
async function meterOutcome(data: JobData, outcome: EncodeOutcome): Promise<void> {
  await postUsageEvent(
    buildUsageEvent({
      attribution: data.attribution ?? UNSTAMPED_ATTRIBUTION,
      contentType: data.contentType,
      outcome,
      manifest: data.manifest,
      measures: data.measures,
      via: data.via,
    })
  )
}

// Exported for unit tests (the polling-first skip). Not part of any public contract.
export async function fireCallback(
  req: JobData,
  status: CallbackPayload['status'],
  error: string | null,
  manifest: Manifest | null
): Promise<void> {
  // Polling-first (managed storage): an encode with no callback URL skips delivery entirely. By the
  // time this runs the manifest is already persisted (job.updateData, before deliverSuccess), so
  // GET /v1/jobs/{jobId} still returns the full result — nothing is lost by not delivering.
  if (!req.callback) return
  if (!config.callbackSecret) {
    // A callback-bearing job in a secretless worker can only be a retained/misrouted job — the
    // enqueue path rejects these. Fail CLOSED: never send an unsigned/empty-secret
    // callback. Throwing routes into the existing delivery-failure handling (manifest already
    // persisted, so the job stays pollable as SUCCEEDED) and surfaces the misconfig to Sentry.
    logEvent('callback_secret_missing', { jobId: req.jobId, status })
    throw new Error('callback requested but MEDIA_ENCODING_CALLBACK_SECRET is not configured')
  }
  await sendCallback(req.callback.url, {
    jobId: req.jobId,
    caller: req.caller,
    status,
    error,
    manifest,
  })
}

/**
 * Persist the durable managed-job snapshot — the terminal record the poll path
 * reads as authority, independent of BullMQ retention. A no-op for a non-managed job (explicit
 * destination, incl. retained older jobs with no `managedDestination`), so production callers
 * are byte-identical. The snapshot is keyed by the RESOLVED attribution (the same identity
 * getEncodingJob derives the key from, and the same `?? UNSTAMPED_ATTRIBUTION` fallback metering uses), so a
 * poll finds it. Throws on a Redis failure so a SUCCESS write can gate terminal success (the worker
 * retries); the FAILED path calls this best-effort.
 */
/** Thrown when a managed SUCCESS has no trustworthy terminal completion timestamp —
 *  we FAIL rather than invent one from the retry wall clock. */
export class ManagedCompletionTimestampMissingError extends Error {}

/** Thrown when the reservation can't be aligned to the terminal snapshot because a different run now
 *  owns it (or it vanished) — we FAIL publication rather than serve a snapshot a newer run can shadow
 *. */
export class ReservationOwnershipLostError extends Error {}

/**
 * Resolve a managed job's terminal completion timestamp by an EXPLICIT decision order,
 * never from the retry wall clock:
 *   1. `managedCompletedAt` persisted in the job data (round-4+; fixed once on the first attempt);
 *   2. else BullMQ's `finishedOn` (a durable terminal timestamp — set on the 'failed'/'completed'
 *      event, so available to the FAILED handler);
 *   3. else null → the caller must fail deliberately (a retained pre-round-4 SUCCESS on redelivery).
 * Exported for unit tests of the decision order.
 */
export function resolveManagedCompletedAt(data: JobData, job: Pick<Job, 'finishedOn'>): string | null {
  if (data.managedCompletedAt) return data.managedCompletedAt
  if (job.finishedOn) return new Date(job.finishedOn).toISOString()
  return null
}

// Exported for unit tests (managed vs non-managed; write-failure propagation). Not a public contract.
export async function persistManagedSnapshot(
  req: JobData,
  status: 'SUCCEEDED' | 'FAILED',
  manifest: Manifest | null,
  error: string | null,
  completedAt: string | null
): Promise<void> {
  if (!req.managedDestination) return
  if (!completedAt) {
    // Never guess a managed completion time from retry wall time. No trustworthy terminal
    // timestamp ⇒ fail deliberately (no snapshot, no URLs) and surface it.
    logEvent('managed_completion_timestamp_missing', { jobId: req.jobId, status })
    throw new ManagedCompletionTimestampMissingError(
      `no trustworthy completion timestamp for managed job ${req.jobId}`
    )
  }
  const identity = req.attribution ?? UNSTAMPED_ATTRIBUTION
  const snapshotExpiresAtMs = await writeManagedSnapshot({
    identity,
    jobId: req.jobId,
    status,
    manifest,
    destination: req.destination,
    managedCompletedAt: completedAt,
    runToken: req.runToken,
    error,
  })
  // Align the reservation to the snapshot's absolute expiry, so a completion
  // later than the enqueue completion-allowance can't leave the snapshot outliving its reservation
  // (the window where a fresh run could re-acquire the id under a still-live snapshot). Compare-and-
  // expire on our own run token — never shortens, never touches another run's. If ownership was lost
  // (a newer run holds the id) or the key vanished, FAIL publication rather than serve an orphanable
  // snapshot; the SUCCESS caller lets this propagate (BullMQ retries), the best-effort FAILED caller
  // swallows it. A pre-round-5 job with no run token skips this (nothing to align).
  if (req.runToken) {
    const outcome = await extendReservationToAtLeast(identity, req.jobId, req.runToken, snapshotExpiresAtMs)
    if (outcome === 'conflict' || outcome === 'vanished') {
      logEvent('managed_reservation_extend_failed', { jobId: req.jobId, status, outcome })
      throw new ReservationOwnershipLostError(
        `managed reservation ${outcome} for ${req.jobId}; refusing to publish an orphaned snapshot`
      )
    }
  }
}

/**
 * Deliver the SUCCEEDED callback. A *permanent* caller rejection (400/422 — malformed
 * payload) is swallowed: re-encoding can't help and a FAILED callback is unwanted. A
 * retryable failure (network/5xx/401/403) is rethrown so BullMQ retries the job — and
 * because the manifest is already persisted, the next attempt only re-delivers.
 */
async function deliverSuccess(req: JobData, manifest: Manifest): Promise<void> {
  try {
    await fireCallback(req, 'SUCCEEDED', null, manifest)
  } catch (err) {
    if (err instanceof CallbackRejectedError) {
      logger.error(
        { event: 'callback_rejected_permanent', jobId: req.jobId, error: err.message },
        'caller permanently rejected the success callback; completing without retry'
      )
      return
    }
    if (err instanceof CallbackBlockedError) {
      // The callback URL no longer resolves to a public address (blocked outright, or a rebind
      // caught at delivery after it passed the enqueue check). Refuse to be an SSRF proxy and
      // complete without retry — the manifest is persisted, so the job stays pollable.
      logger.error(
        { event: 'callback_blocked_permanent', jobId: req.jobId, error: err.message },
        'refused to deliver the success callback (URL does not resolve to a public address); completing without retry'
      )
      return
    }
    throw err
  }
}

/** Honor privacy.retainSource===false by deleting the source after delivery. Called on
 *  both the first-success path and the redelivery retry path so a callback outage doesn't
 *  leave the source behind. */
async function maybeDeleteSource(req: JobData): Promise<void> {
  if (req.privacy?.retainSource !== false) return
  const { deleteSourceObject } = await import('./storage')
  let deleted = false
  let lastError: unknown
  for (let attempt = 1; attempt <= 3 && !deleted; attempt++) {
    try {
      await deleteSourceObject(req.source.bucket, req.source.key)
      deleted = true
    } catch (err) {
      lastError = err
    }
  }
  if (!deleted) {
    logger.error(
      {
        event: 'source_delete_failed',
        jobId: req.jobId,
        bucket: req.source.bucket,
        key: req.source.key,
        error: lastError instanceof Error ? lastError.message : String(lastError),
      },
      'retainSource=false but source deletion failed after retries; source may persist'
    )
    // A retained source under retainSource=false is a privacy/retention breach, not just a
    // failed cleanup — surface it for alerting, not only the log stream.
    captureException(lastError, {
      tags: { process: 'worker', event: 'source_delete_failed', jobId: req.jobId },
    })
  }
}

// Exported for unit tests (snapshot-before-callback ordering; write-failure retry). The Fly worker
// process still drives it through the BullMQ Worker below.
export async function processJob(job: Job<JobData>): Promise<Manifest> {
  const req = job.data
  const startedAt = Date.now()

  // Re-authorize BOTH halves of the enqueue-time bucket policy against the CURRENT config, BEFORE
  // any S3 work — the worker must never trust a verdict computed under config that has since changed
  // between enqueue and execution (a deploy, an operator edit). Runs before the redelivery fast path
  // too, so a now-forbidden job does no further S3. Unstamped legacy jobs resolve to
  // UNSTAMPED_ATTRIBUTION (majr/majr) — the identity their metering, snapshots, and visibility use.
  const attribution = req.attribution ?? UNSTAMPED_ATTRIBUTION

  // (1) Per-identity grants bound the NON-SCRATCH sides: a job enqueued while BUCKET_GRANTS was unset
  //     must not slip past a policy enabled before the worker reached it. Scratch
  //     sides are prefix-scoped, not grant-scoped, so pass them null.
  const grantVerdict = authorizeBuckets(
    attribution,
    {
      source: isScratchBucket(req.source.bucket) ? null : req.source,
      destination: isScratchBucket(req.destination.bucket) ? null : req.destination,
    },
    config.bucketGrants
  )
  if (!grantVerdict.ok) {
    logEvent('job_grant_denied', { jobId: req.jobId, field: grantVerdict.field })
    throw new Error(`bucket grant denied (${grantVerdict.field})`)
  }

  // (2) Managed-namespace ownership bounds the SCRATCH sides — the mirror of the grant check, and the
  //     same guard enqueue runs. Enqueue exempts a scratch side from grants BECAUSE ownership fences it
  //     to this tenant's uploads/{account}/{product}/ or outputs/{account}/{product}/ prefix; that
  //     fence must be re-asserted here or the exemption is unbacked. Without it, a job that named an
  //     ORDINARY bucket at enqueue (grant-checked; ownership a no-op) which is LATER redesignated
  //     SCRATCH would face NEITHER check at the worker — the grant side skipped (scratch => null) and
  //     the namespace never verified — letting it read/write outside its tenant prefix in the shared
  //     scratch bucket. isScratchBucket reads the CURRENT config, so this
  //     catches a bucket that only became scratch after enqueue. A no-op for non-scratch buckets, so
  //     production callers are byte-identical.
  const ownershipVerdict = validateManagedOwnership(attribution, {
    source: req.source,
    destination: req.destination,
  })
  if (!ownershipVerdict.ok) {
    logEvent('job_ownership_denied', { jobId: req.jobId, field: ownershipVerdict.field })
    throw new Error(`managed ownership denied (${ownershipVerdict.field})`)
  }

  // Scratch dir: unique per QUEUE job — the caller-supplied jobId alone no longer is (internal
  // ids are namespaced per product, so two products may legitimately run the same jobId
  // concurrently; a shared dir would interleave their intermediates). The name is a fixed-length
  // hash of the internal id, NOT the id itself: the namespace prefix pushes a max-length (255)
  // caller jobId past the 255-byte filename limit, and the id's separator/charset must never
  // matter to the filesystem. Hex output also can't traverse, but resolve-and-check stays as
  // defense in depth — the `finally` rm() must never escape the scratch root.
  //
  // Job dirs live under a SERVICE-OWNED namespace dir inside SCRATCH_DIR (scratchJobsRoot), not at
  // its top level: creating that dir is what marks the contents as ours, so the boot sweep has
  // real provenance to act on even when SCRATCH_DIR is misconfigured to a shared directory
  //.
  const scratchRoot = scratchJobsRoot()
  const scratchId = createHash('sha256').update(String(job.id ?? req.jobId)).digest('hex').slice(0, 32)
  const scratchDir = path.resolve(scratchRoot, scratchId)
  if (path.dirname(scratchDir) !== scratchRoot) {
    throw new Error(`invalid scratch path for job ${req.jobId}`)
  }

  // One try/finally around BOTH paths so the scratch dir is always cleaned — including the
  // redelivery fast path, where a worker killed before the first attempt's cleanup would
  // otherwise leak intermediates under SCRATCH_DIR.
  try {
    // Retry after a good encode whose callback couldn't be delivered: skip re-encoding and
    // re-attempt delivery of the manifest we already produced and persisted. Re-assert the durable
    // snapshot first (idempotent NX — a no-op if the first attempt already wrote it) so the poll
    // record exists on this path too, even if the original attempt died before writing it.
    if (req.manifest) {
      await persistManagedSnapshot(req, 'SUCCEEDED', req.manifest, null, resolveManagedCompletedAt(req, job))
      await deliverSuccess(req, req.manifest)
      await maybeDeleteSource(req)
      return req.manifest
    }

    // Encoder presence is validated at enqueue time (the API 400s otherwise); this is a
    // defensive guard for jobs enqueued out-of-band.
    const encoder = selectEncoder(req.contentType)
    if (!encoder) {
      throw new Error(`no encoder for content type ${req.contentType}`)
    }

    logEvent('job_started', {
      jobId: req.jobId,
      caller: req.caller,
      contentType: req.contentType,
      attempt: job.attemptsMade, // BullMQ sets this to the current attempt number (1-based)
    })

    await mkdir(scratchDir, { recursive: true })
    // Track partial cost as it accrues: if the transform throws AFTER the download (ffmpeg
    // rejecting hostile media is the canonical case), the FAILED meter point must still see
    // the input bytes and elapsed time that were really spent.
    let observedInputBytes: number | undefined
    let encodeResult
    try {
      encodeResult = await encoder.encode({
        jobId: req.jobId,
        contentType: req.contentType,
        source: req.source,
        destination: req.destination,
        outputs: req.outputs,
        scratchDir,
        onInputBytes: (bytes) => {
          observedInputBytes = bytes
        },
      })
    } catch (err) {
      // Persist the partial measures for the 'failed' handler (it only has job.data). This
      // catch wraps ONLY the encode call, so it can never run after a success and thus never
      // clobber persisted full measures + manifest (the delivery-retry path). Each attempt's
      // partials ACCUMULATE onto the prior attempts' (every retry re-downloads and re-burns
      // CPU — the terminal event reports the job's total incurred cost; jobs:1 keeps it
      // per-job, not per-attempt). Best-effort — persistence failure must never mask the
      // encode error.
      try {
        await job.updateData({
          ...req,
          measures: accumulateMeasures(req.measures, {
            inputBytes: observedInputBytes,
            encodeMs: Date.now() - startedAt,
          }),
        })
      } catch {
        /* the FAILED event will carry jobs:1 only — still metered */
      }
      throw err
    }
    const { manifest, inputBytes, outputBytes } = encodeResult

    // Persist the manifest (and the encode-cost measures) before delivering: a retryable
    // delivery failure then re-delivers on the next attempt (no re-encode) — and when that
    // retry completes the job, metering still reports the real encode cost. Accumulated onto
    // prior FAILED attempts' partials: a success on attempt 2 still spent attempt 1's
    // download and CPU, and the SUCCEEDED event must carry that. A later terminal failure is
    // recognized as a delivery problem rather than reported to the caller as an encode
    // failure.
    const measures = accumulateMeasures(req.measures, {
      inputBytes,
      outputBytes,
      encodeMs: Date.now() - startedAt,
    })
    // Fix the managed completion timestamp ONCE, alongside the manifest, so `managedExpiresAt` is
    // anchored to real completion — a delayed retry reuses it rather than recomputing from retry
    // wall time. Persisted in job data before the snapshot write, so
    // it survives a process restart and is visible to every retry.
    const completed: JobData = { ...req, manifest, measures }
    if (completed.managedDestination && !completed.managedCompletedAt) {
      completed.managedCompletedAt = new Date().toISOString()
    }
    await job.updateData(completed)
    // Write the durable managed snapshot BEFORE terminal success is externally observable — before
    // the callback below and before this processor returns (which marks the job complete / makes a
    // poll report SUCCEEDED). A managed poll therefore never observes success with no retrievable
    // result. A Redis failure here throws, failing this attempt so BullMQ retries the whole
    // operation idempotently (the manifest is already persisted, so the retry re-delivers without
    // re-encoding, and the NX write can't duplicate media or move the expiry). If the managed
    // lifetime has already elapsed by a very delayed retry, the write throws
    // ManagedLifetimeExhaustedError — the job fails deliberately instead of publishing dead URLs.
    await persistManagedSnapshot(completed, 'SUCCEEDED', manifest, null, resolveManagedCompletedAt(completed, job))
    await deliverSuccess(completed, manifest)

    // Delete the source only AFTER the result is safely delivered. If the callback fails,
    // the source stays downloadable for re-delivery.
    await maybeDeleteSource(req)

    logEvent('job_succeeded', {
      jobId: req.jobId,
      caller: req.caller,
      encodeMs: Date.now() - startedAt,
      mediaType: manifest.type,
    })
    return manifest
  } finally {
    await rm(scratchDir, { recursive: true, force: true })
  }
}

/**
 * Boot-time sweep of leaked per-job scratch dirs. The per-job `finally rm(scratchDir)` is the ONLY
 * steady-state cleanup, and it never runs on a hard kill (OOM on hostile media, Fly kill_timeout
 * force-kill) — and SCRATCH_DIR lives on the machine's rootfs, which PERSISTS across crash-restarts
 * (only a redeploy resets it). Sources are up to 2 GiB plus renditions, so a few OOM loops between
 * deploys can ENOSPC the worker while /healthz stays green. Sweeping at boot — before the Worker
 * exists, so nothing owns any scratch dir yet — bounds the leak to one crash's worth.
 *
 * PROVENANCE, not name-inference: the sweep operates ONLY inside the
 * service-owned namespace dir this worker itself creates (scratchJobsRoot — SCRATCH_DIR/
 * media-encoding-scratch), so a SCRATCH_DIR misconfigured to a shared directory (`/tmp`, a mounted
 * workdir) exposes none of that directory's own contents: a top-level 32-hex dir there is simply
 * outside the namespace. Within the namespace, only real DIRECTORIES (Dirent lstat semantics — a
 * symlink is never a directory and never followed) with the 32-hex job shape are removed.
 *
 * Topology premise, stated: fly.toml runs ONE worker process (concurrency 1) per machine on
 * machine-local storage, so at boot nothing owns any dir under the namespace. Running N workers
 * against one SHARED mount would violate that premise — give each its own SCRATCH_DIR before
 * doing that; the sweep (and the per-job dirs themselves) assume single ownership of the
 * namespace.
 *
 * Sync on purpose: it must finish before job processing starts, and boot is the one place blocking
 * is free. Best-effort: failures are logged and boot proceeds (the pre-sweep state). Only a missing
 * namespace (ENOENT — first boot, nothing encoded yet) is silent; any OTHER enumeration failure is
 * logged, because per-job mkdir can still succeed under e.g. write+execute-only permissions and
 * the leak would otherwise return with no diagnostic.
 */
const JOB_SCRATCH_DIR_NAME = /^[0-9a-f]{32}$/
// The service-owned namespace under SCRATCH_DIR. ensureScratchNamespace creates/validates THIS dir
// as one we own (a co-tenant's symlink or file planted at this path is refused, never swept
// through), and processJob's recursive mkdir populates it — that ownership is what the sweep acts on.
const SCRATCH_JOBS_NAMESPACE = 'media-encoding-scratch'

export function scratchJobsRoot(): string {
  return path.resolve(config.worker.scratchDir, SCRATCH_JOBS_NAMESPACE)
}

export function sweepScratchRoot(scratchRoot: string): number {
  let removed = 0
  // Refuse to enumerate through a symlinked or non-directory root: readdirSync would FOLLOW a
  // symlink into a foreign tree and the rmSync below would then delete inside the TARGET. lstat
  // reads the entry itself (never dereferences), so a planted symlink is refused, not adopted.
  // ENOENT (no namespace yet — first boot) is simply nothing to sweep.
  let rootStat: import('node:fs').Stats
  try {
    rootStat = lstatSync(scratchRoot)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn({ event: 'scratch_boot_sweep_enumeration_failed' }, String(err))
    }
    return 0
  }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    logger.warn(
      { event: 'scratch_boot_sweep_refused', symlink: rootStat.isSymbolicLink() },
      `refusing to sweep a non-owned scratch root at ${scratchRoot}`
    )
    return 0
  }
  let entries: import('node:fs').Dirent[]
  try {
    entries = readdirSync(scratchRoot, { withFileTypes: true })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn({ event: 'scratch_boot_sweep_enumeration_failed' }, String(err))
    }
    return 0 // ENOENT: no scratch root yet (first boot) — nothing to sweep
  }
  for (const entry of entries) {
    // Both conditions are the positive identification: processJob only ever mkdirs REAL
    // directories with 32-hex names. A same-named file or symlink is not ours — never touch it.
    if (!entry.isDirectory() || !JOB_SCRATCH_DIR_NAME.test(entry.name)) continue
    try {
      rmSync(path.join(scratchRoot, entry.name), { recursive: true, force: true })
      removed += 1
    } catch (err) {
      logger.warn({ event: 'scratch_boot_sweep_entry_failed', entry: entry.name }, String(err))
    }
  }
  return removed
}

/**
 * Establish this service's OWNED scratch namespace before the boot sweep runs. Provenance is the
 * whole basis for the sweep deleting anything (it removes only 32-hex dirs INSIDE this namespace),
 * so the namespace itself must be one we own — not a foreign entry a co-tenant planted on a shared
 * SCRATCH_DIR. lstat (never stat) inspects the entry without dereferencing it:
 *   - absent (ENOENT) -> create it, then RE-lstat (recursive mkdir silently FOLLOWS a symlink
 *                        planted in the lstat->mkdir window, so the just-created path is re-checked)
 *   - real directory  -> ours, or a prior boot's; accept it for sweeping
 *   - symlink / file  -> REFUSE: a symlinked namespace would make readdir/rm act on the TARGET's
 *                        tree. Skip the sweep; leave the foreign entry untouched.
 * Returns the validated root, or null when the namespace is unsafe to touch. Both paths converge on
 * the same symlink/non-dir refusal below.
 */
export function ensureScratchNamespace(): string | null {
  const root = scratchJobsRoot()
  let st: import('node:fs').Stats
  try {
    st = lstatSync(root)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn({ event: 'scratch_namespace_stat_failed' }, String(err))
      return null
    }
    // Absent: create it, then RE-lstat before trusting it. A co-tenant on a shared SCRATCH_DIR
    // could plant a symlink in the window between the lstat above and this mkdir; recursive mkdir
    // SUCCEEDS on a symlink that already points to a dir (it follows the link), so without the
    // second lstat the create path would hand back a symlinked namespace as "owned" and the worker
    // would write through it. Re-lstat routes the just-created path through the same refusal as an
    // already-existing one.
    try {
      mkdirSync(root, { recursive: true })
    } catch (mkErr) {
      logger.warn({ event: 'scratch_namespace_create_failed' }, String(mkErr))
      return null
    }
    try {
      st = lstatSync(root)
    } catch (reErr) {
      logger.warn({ event: 'scratch_namespace_stat_failed' }, String(reErr))
      return null
    }
  }
  if (st.isSymbolicLink() || !st.isDirectory()) {
    logger.warn(
      { event: 'scratch_namespace_refused', symlink: st.isSymbolicLink() },
      `refusing a non-owned scratch namespace at ${root} — boot sweep skipped`
    )
    return null
  }
  return root
}

export function startWorker(): Worker<JobData> {
  initSentry('worker')
  initPosthog('worker')
  // No hard secret requirement: a polling-only deployment needs none — callback-
  // bearing enqueues are rejected up front, and any callback job that still reaches us fails closed
  // in fireCallback rather than sending unsigned. When a secret IS set, delivery is unchanged.
  if (!config.callbackSecret) {
    logger.info(
      { event: 'callback_signing_disabled' },
      'MEDIA_ENCODING_CALLBACK_SECRET unset — polling-only mode; callback-bearing jobs are refused'
    )
  }

  // Leaked scratch from a previous hard-killed run (see sweepScratchRoot) — clear it before the
  // Worker starts reserving jobs. ensureScratchNamespace FAILS CLOSED: if it can't establish a
  // namespace dir we own (a symlink/foreign non-dir at that path, or an un-createable path), we do
  // NOT start reserving jobs — otherwise processJob's mkdir/writes/rm would still traverse that
  // suspect path into a foreign tree even though the sweep was skipped. On the
  // single-tenant machine rootfs this never triggers (we create the dir ourselves); a persistent
  // failure is a genuine misconfiguration, and refusing to run is the honest, safe signal.
  const scratchRoot = ensureScratchNamespace()
  if (!scratchRoot) {
    throw new Error(
      'media-encoding worker refusing to start: scratch namespace is not a service-owned directory ' +
        '(see the scratch_namespace_refused log) — fix SCRATCH_DIR before restarting'
    )
  }
  const swept = sweepScratchRoot(scratchRoot)
  if (swept > 0) {
    logEvent('scratch_boot_sweep', { removed: swept })
  }

  const worker = new Worker<JobData>(QUEUE_NAME, processJob, {
    connection: createWorkerConnection(),
    concurrency: config.worker.concurrency,
  })

  // Deploys stop this process with a signal, not an error. Close the worker FIRST — it stops
  // reserving new jobs and waits for the active one — so the analytics flush window can never
  // overlap a fresh encode that exit(0) would kill mid-flight (stall-detect + retry would then
  // re-burn the download and CPU). Then flush the queue (flushAt:1 STARTS each send; it does
  // not wait). All bounded; Fly's kill_timeout force-kills regardless, so this only shortens
  // the loss window, never holds a deploy.
  for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    process.once(sig, () => {
      void worker
        .close()
        .catch(() => {})
        // Drain the terminal handlers' durable side effects (metering, snapshots, callbacks)
        // before flushing analytics and exiting — close() only waited for the processor.
        .then(() => Promise.allSettled([...terminalWork]))
        .then(() => shutdownPosthog())
        .finally(() => process.exit(0))
    })
  }

  // Fires exactly once per successful job — first-attempt and delivery-retry completions
  // alike — strictly after processJob resolved (callback already delivered). The one
  // SUCCEEDED metering point.
  // Terminal listeners run ASYNC work the EventEmitter never awaits (metering; the failed
  // handler's snapshots/callbacks/cleanup). worker.close() waits for the PROCESSOR only, so a
  // graceful shutdown must ALSO drain these — or exit(0) lands after BullMQ marks the job
  // terminal (never retried) but before its durable side effects finish: a permanently lost
  // billing event or FAILED callback.
  const terminalWork = new Set<Promise<unknown>>()
  const track = (work: Promise<unknown>) => {
    terminalWork.add(work)
    void work.finally(() => terminalWork.delete(work))
  }

  worker.on('completed', (job) => {
    if (!job) return
    track(meterOutcome(job.data, 'SUCCEEDED'))
    // Analytics from HERE — not processJob — for the same reason metering is: this fires once
    // per successful job, first-attempt and delivery-retry completions alike (the manifest fast
    // path returns before processJob's encode block). encodeMs is the persisted MEASURED encode
    // cost (accumulated across attempts), never wall time that would fold in snapshot/callback
    // latency; attribution is the credential-resolved pair, so two accounts' same-named
    // products can never merge into one distinct id (mirrors buildUsageEvent).
    const attribution = job.data.attribution ?? UNSTAMPED_ATTRIBUTION
    const manifest = job.data.manifest
    captureUsage('job_succeeded', analyticsId(attribution), {
      account: attribution.account,
      product: attribution.product,
      mediaType: manifest?.type,
      encodeMs: job.data.measures?.encodeMs,
      attempts: job.attemptsMade,
      renditions: manifest && 'renditions' in manifest ? manifest.renditions.length : undefined,
    })
  })

  worker.on('failed', (job, err) => {
    if (!job) return
    track(handleTerminalFailure(job, err))
  })

  async function handleTerminalFailure(job: Job<JobData>, err: Error | undefined): Promise<void> {
    const attempts = job.opts.attempts ?? 1
    logEvent('job_attempt_failed', {
      jobId: job.id,
      attemptsMade: job.attemptsMade,
      error: err?.message,
    })
    if (job.attemptsMade < attempts) return // more retries pending

    // A job that already produced a manifest encoded fine — a terminal failure here is a
    // callback DELIVERY problem, not an encode failure. Never report it to the caller as
    // FAILED (that would mark a good upload broken); leave it for ops / the caller-side
    // stuck-upload sweep.
    if (job.data?.manifest) {
      logEvent('encode_ok_delivery_failed', { jobId: job.id })
      // Encode succeeded but every SUCCEEDED-callback retry was exhausted → the caller never
      // learns, so the upload is stuck-but-encoded until the caller-side sweep. That's a
      // terminal delivery failure too — alert on it (the branch returns before the genuine-
      // failure capture below, so without this it would be invisible to Sentry).
      captureException(err ?? new Error('success callback delivery exhausted'), {
        tags: {
          process: 'worker',
          event: 'encode_ok_delivery_failed',
          jobId: job.id,
          caller: job.data?.caller,
        },
      })
      // Same event name as the log/Sentry lines at this branch (their pre-existing taxonomy:
      // manifest present = the encode succeeded and the job still died terminally). The error
      // CLASS rides along so a snapshot-write failure is distinguishable from a callback one in
      // the metric without forking the three surfaces' naming here.
      const deliveryAttribution = job.data?.attribution ?? UNSTAMPED_ATTRIBUTION
      captureUsage(
        'encode_ok_delivery_failed',
        analyticsId(deliveryAttribution),
        {
          account: deliveryAttribution.account,
          product: deliveryAttribution.product,
          attempts: job.attemptsMade,
          error: err?.name,
        }
      )
      // Encode succeeded (status reports SUCCEEDED) and no further attempt will run — still
      // honor retainSource=false so the source isn't left behind.
      await maybeDeleteSource(job.data)
      // The encode itself succeeded and cost real CPU/bytes — meter it as SUCCEEDED even
      // though delivery exhausted ('completed' will never fire for this job).
      await meterOutcome(job.data, 'SUCCEEDED')
      return
    }

    // Persist a durable FAILED snapshot so a managed poll reports the terminal failure even after
    // BullMQ evicts the job. Best-effort (no throw): the failed BullMQ job is retained 7d as the
    // backstop, and this handler is already the terminal path — a snapshot-write error must not mask
    // the encode failure. A no-op for non-managed jobs.
    try {
      // FAILED metadata: `finishedOn` is set on this 'failed' event (a durable terminal timestamp);
      // `?? now` is only a backstop — a FAILED snapshot has no URLs, so an approximate time is fine.
      await persistManagedSnapshot(
        job.data,
        'FAILED',
        null,
        'encode failed',
        resolveManagedCompletedAt(job.data, job) ?? new Date().toISOString()
      )
    } catch (e) {
      logger.error(
        { event: 'managed_snapshot_write_failed', jobId: job.id, error: e instanceof Error ? e.message : String(e) },
        'failed to persist terminal FAILED snapshot; managed poll relies on the retained BullMQ job'
      )
    }

    // Genuine encode failure (retries exhausted, no manifest ever produced) → report to
    // Sentry with the real error, then send the caller a generic FAILED callback. The alert
    // carries the actual ffmpeg/storage error; the caller's DB never sees stderr.
    captureException(err ?? new Error('encode failed'), {
      tags: {
        process: 'worker',
        event: 'job_failed',
        jobId: job.id,
        caller: job.data?.caller,
        contentType: job.data?.contentType,
      },
    })
    const failedAttribution = job.data?.attribution ?? UNSTAMPED_ATTRIBUTION
    captureUsage('job_failed', analyticsId(failedAttribution), {
      account: failedAttribution.account,
      product: failedAttribution.product,
      attempts: job.attemptsMade,
      contentType: job.data?.contentType,
      error: err?.name,
    })
    try {
      await fireCallback(job.data, 'FAILED', 'encode failed', null)
    } catch (e) {
      // The terminal FAILED callback couldn't be delivered and we can't re-drive it from a
      // terminal BullMQ job. The caller-side stuck-upload sweep is the backstop (a dedicated
      // callback outbox would be the structural fix). Error level so it's alertable.
      logger.error(
        {
          event: 'callback_failed_terminal',
          jobId: job.id,
          error: e instanceof Error ? e.message : String(e),
        },
        'failed to deliver terminal FAILED callback; relying on caller-side stuck-upload sweep'
      )
      captureException(e, {
        tags: { process: 'worker', event: 'callback_failed_terminal', jobId: job.id },
      })
    }
    // Genuine encode failure: retries exhausted, no manifest ever produced. COGS was still
    // incurred (downloads, failed ffmpeg runs) — meter it with status FAILED; whether failed
    // work is chargeable is a billing decision, not a ledger one. After the callback attempt,
    // like every metering point.
    await meterOutcome(job.data, 'FAILED')
  }

  worker.on('error', (err) => {
    logger.error({ event: 'worker_error', err })
    captureException(err, { tags: { process: 'worker', event: 'worker_error' } })
  })

  startIdleSleep(worker, () => Promise.allSettled([...terminalWork]))

  logger.info({
    event: 'worker_started',
    queue: QUEUE_NAME,
    concurrency: config.worker.concurrency,
  })
  return worker
}


/**
 * Settle an ambiguous stop by watching this machine's own state for a bounded window.
 *
 *   'departing'  a read POSITIVELY showed a non-`started` state — the stop landed.
 *   'running'    every read showed `started` for the whole window — the stop never landed.
 *   'unknown'    Fly could not be read at all — we learned nothing.
 *
 * The three-way return is the whole point. A previous version collapsed
 * `unknown` into "the stop landed", which is the one inference that can wedge the service
 * permanently: closing the worker while the machine is in fact still `started` means every wake
 * AND the reconciler see a live machine, issue no `/start`, and nothing ever brings consumption
 * back. An unreadable API is not evidence about the machine.
 *
 * Transient read failures inside the window are tolerated rather than fatal — we keep polling and
 * only report `unknown` if the window closes without a single successful read.
 */
type StopSettlement = 'departing' | 'running' | 'unknown'

/**
 * States that POSITIVELY indicate the machine is going away. Only these authorize the
 * irreversible close.
 *
 * `!== 'started'` is not good enough: `starting` and `replacing` are states
 * flyMachines itself treats as LIVE. A machine passing through one of those while an
 * indeterminate stop never landed would be read as departing, we would close the worker, and the
 * machine would settle back to `started` with no consumer — every wake and the reconciler then
 * see a live machine, issue no /start, and queued jobs strand forever. `failed` is deliberately
 * absent too: it is not evidence of a stop, and the reconciler can always start a fresh machine.
 */
const DEPARTING_STATES = new Set([
  'stopping',
  'stopped',
  'suspending',
  'suspended',
  'destroying',
  'destroyed',
])

async function settleAmbiguousStop(): Promise<StopSettlement> {
  const deadline = Date.now() + config.worker.stopSettleMs
  let sawStarted = false
  // Every read and every sleep is bounded by what is LEFT of the settle window, not by its own
  // independently configured timeout. FLY_API_TIMEOUT_MS and WORKER_STOP_SETTLE_MS are separate
  // knobs, so a 60s Fly timeout under a 10s settle window would otherwise hold the worker paused
  // for a minute — and a paused worker consumes nothing while wakes and the reconciler both see a
  // live machine and cannot resume it. The window is a real deadline, not a hint.
  while (Date.now() < deadline) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    const state = await readSelfState(Math.min(config.fly.timeoutMs, remaining))
    // Positive proof the machine is going away — the only condition that may close the worker.
    if (state !== null && DEPARTING_STATES.has(state)) return 'departing'
    // `started`, `starting`, `replacing`, `created` are all live-or-becoming-live: keep watching.
    if (state !== null) sawStarted = true
    const left = deadline - Date.now()
    if (left <= 0) break
    await new Promise((r) => setTimeout(r, Math.min(config.worker.stopSettlePollMs, left)))
  }
  return sawStarted ? 'running' : 'unknown'
}

/**
 * The sleep half of the scale-to-zero worker (see flyMachines.ts for the wake half).
 *
 * Stops this machine once the queue has been continuously empty for `WORKER_IDLE_STOP_MS`. The
 * timer is the least interesting part; what matters is that every path out of here is safe:
 *
 *  - WORK-AWARE, not connection-aware. Each check re-reads real BullMQ depth, so a long ffmpeg
 *    run can never look idle. This is exactly why Fly's proxy autostop was not an option: an
 *    encode holds no connection, so the proxy would stop the machine mid-job.
 *  - CONTINUOUS idleness. One non-empty observation resets the clock, so the window measures a
 *    genuinely quiet queue rather than a lucky sample between two jobs.
 *  - REVERSIBLE. The shutdown sequence pauses rather than closes, and every abort resumes and
 *    keeps the timer alive. `close()` is terminal: if the Fly stop then failed, the machine would
 *    sit `started` and consuming nothing, and — because a wake sees `started` as live and issues
 *    no start — nothing would ever recover it.
 *  - RACE-CLOSED at both ends. Counts are re-read after the pause, and a sleep-intent key in
 *    Redis is re-verified immediately before the stop, so an enqueue that crossed us cancels the
 *    sleep instead of being stranded.
 *
 * `delayed` counts because a job in exponential backoff is scheduled work; sleeping through its
 * retry would strand it. Unset idleStopMs (the default) disables all of this.
 */
export function startIdleSleep(
  worker: Worker<JobData>,
  /** Drains the terminal listeners' durable side effects — see `terminalWork` in startWorker. */
  drainTerminalWork: () => Promise<unknown> = async () => {}
): NodeJS.Timeout | null {
  if (config.worker.idleStopMs <= 0) return null

  let idleSince: number | null = null
  // Claimed SYNCHRONOUSLY at tick entry, before any await. setInterval does not wait for an async
  // callback to finish, so a poll interval shorter than a slow encodeQueueCounts() lets two ticks
  // overlap. Setting the guard after the first await was too late: both would pass it, both would
  // reach the shutdown sequence, and their competing sleep-intent tokens would make one abort and
  // resume while the other called stopSelf() — a newly reserved encode killed by the stop
  //. Claiming before any await makes overlap impossible.
  let inTick = false
  let sleepCounter = 0

  const busyCount = (c: { waiting: number; active: number; delayed: number; paused: number }) =>
    c.waiting + c.active + c.delayed + c.paused

  const timer = setInterval(async () => {
    if (inTick) return
    inTick = true
    // Tracks "we paused and have neither resumed nor closed", so any throw below cannot leave the
    // worker paused and silently consuming nothing.
    let paused = false
    try {
      if (busyCount(await encodeQueueCounts()) > 0) {
        idleSince = null
        return
      }
      if (idleSince === null) {
        idleSince = Date.now()
        return
      }
      if (Date.now() - idleSince < config.worker.idleStopMs) return

      const idleMs = Date.now() - idleSince
      // Reversible: stop reserving new jobs (and let any active one finish) WITHOUT tearing the
      // worker down, so every branch below can still resume.
      await worker.pause()
      paused = true

      const abort = async (reason: string) => {
        worker.resume()
        paused = false
        idleSince = null
        logEvent('worker_idle_sleep_aborted', { reason })
      }

      // A job could have been accepted between the last count read and the pause. Its wake saw us
      // `started` and issued no start, so stopping now would strand it.
      if (busyCount(await encodeQueueCounts()) > 0) return void (await abort('work_arrived'))

      // close() waits for the processor only. These are the terminal listeners' durable side
      // effects — metering, snapshots, FAILED callbacks — and Fly halting the machine mid-flight
      // would lose them permanently (they are not retried).
      await drainTerminalWork()

      // Publish intent, then re-read the queue, then verify the intent survived. Any wake in
      // between clears the key, so a crossing enqueue cancels the sleep. Fails safe: a missing
      // key aborts.
      const token = `${config.fly.machineId || 'local'}:${Date.now()}:${++sleepCounter}`
      await markSleepIntent(token)
      if (busyCount(await encodeQueueCounts()) > 0) return void (await abort('work_arrived_late'))
      if (!(await sleepIntentHolds(token))) return void (await abort('wake_crossed'))

      logEvent('worker_idle_sleep', { idleMs })
      const outcome = await stopSelf()
      if (outcome === 'failed') return void (await abort('stop_failed'))
      if (outcome === 'indeterminate') {
        // We never saw a response, so the stop may still be queued to execute at Fly. Resuming
        // blindly would let this worker reserve a job on a machine that is about to vanish.
        //
        // One state read is NOT proof: a stop that reached Fly may not have moved
        // the machine off `started` yet, so an immediate read says `started` and we would resume
        // straight into the pending stop. So we stay PAUSED and watch until the ambiguity settles
        // — a real stop shows up well inside this window, and staying paused costs nothing but a
        // few idle seconds on a machine we were trying to shut down anyway.
        const settlement = await settleAmbiguousStop()
        if (settlement === 'departing') {
          // POSITIVE proof the machine is going away. This is the only branch allowed to close.
          clearInterval(timer)
          paused = false
          await worker.close().catch(() => {})
          return
        }
        // 'running'  -> the stop never landed.
        // 'unknown'  -> we could not read Fly, so we know nothing about the machine.
        //
        // Both resume, and `unknown` resuming is deliberate. The two failure modes
        // are not symmetric: resuming into a late stop interrupts one encode, which BullMQ's
        // stalled-job recovery re-queues and the reconciler re-wakes — recoverable. Closing a
        // worker whose machine stayed `started` is NOT recoverable: every wake and the reconciler
        // both read a live machine, issue no `/start`, and consumption never returns. Never trade
        // a recoverable interruption for a permanent wedge.
        return void (await abort(
          settlement === 'running' ? 'stop_never_landed' : 'stop_state_unreadable'
        ))
      }

      // The stop was accepted; the machine is going away. Release BullMQ's lock on the way out.
      clearInterval(timer)
      paused = false
      await worker.close().catch(() => {})
    } catch (err) {
      // Never read an error as "empty" — that is the one failure here that could stop a machine
      // with work outstanding. Reset the clock and try again next tick.
      idleSince = null
      logger.warn(
        { event: 'worker_idle_check_failed', error: err instanceof Error ? err.message : String(err) },
        'idle check failed; staying awake'
      )
    } finally {
      // A throw anywhere after the pause must not leave the worker paused forever.
      if (paused) worker.resume()
      inTick = false
    }
  }, config.worker.idlePollMs)

  // Never hold the process open on our account: if everything else has finished, this timer
  // should not be the reason the machine lives on.
  timer.unref?.()
  return timer
}

if (require.main === module) {
  startWorker()
}
