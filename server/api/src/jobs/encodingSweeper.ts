/**
 * Stuck-upload sweeper — pull-based backstop for the media-encoding SOA cutover.
 *
 * An upload's terminal status arrives via a single signed callback (encodingCallback). If that
 * one callback is never delivered or accepted — a callback-secret mismatch that outlasts the
 * service's retry window, a sustained webhook outage — the Upload row stays PENDING/PROCESSING
 * forever and its gating Post/Track never goes READY (refreshStatus short-circuits while any
 * upload is PENDING).
 *
 * This job runs on an interval and, for every upload that has sat past the encode SLA,
 * polls the service's GET /v1/jobs/:jobId (jobId == uploadId) and either re-drives the
 * upload to its real terminal state (recovering the manifest) or marks it FAILED so the
 * UI/notifications reflect it. Reconciliation reuses the exact path the webhook uses
 * (reconcileUploadTerminalResult), so the push and pull routes can't diverge.
 */

import { Queue, Worker } from 'bullmq'
import IORedis from 'ioredis'

import { db } from 'src/lib/db'
import { logger } from 'src/lib/logger'
import {
  getJobStatus,
  reconcileUploadTerminalResult,
} from 'src/lib/mediaEncoding'
import Sentry from 'src/lib/sentry'
import * as Post from 'src/services/posts/posts'
import * as Track from 'src/services/tracks/tracks'

type SweepJobData = Record<string, never>

const connection = new IORedis(process.env.REDIS_URL, {
  family: 6,
})

// Without an 'error' listener an ioredis connection error can crash the process on some
// failures and is otherwise invisible. The sweep only logs on a successful run, so a wedged
// or unreachable Redis would silently stop the backstop with no signal — surface it.
//
// ioredis emits 'error' on every failed reconnect attempt, so a single outage would flood
// Sentry with duplicates. Log every error (cheap; lands in PostHog Logs) but capture to Sentry only
// once per outage — on the first error, re-armed when the connection next becomes ready.
let redisErrorReported = false
connection.on('error', (err) => {
  logger.error(
    { module: 'encodingSweeper', err },
    'sweeper redis connection error'
  )
  if (!redisErrorReported) {
    redisErrorReported = true
    Sentry.captureException(err)
  }
})
connection.on('ready', () => {
  redisErrorReported = false
})

export const queueName = 'EncodingSweeper'
export const queue = new Queue<SweepJobData>(queueName, {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
  },
})

// Parse a positive number from a (dot-accessed) env value, falling back when unset or
// unparseable so a typo can't silently disable (NaN) or invert (negative) the sweep.
// Callers must read process.env via dot notation — Redwood statically replaces those at
// build, and computed process.env[...] access breaks in production.
const positiveEnvNumber = (
  raw: string | undefined,
  fallback: number
): number => {
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

// Default SLA: an upload may sit in PENDING/PROCESSING this long before we reconcile it
// against the service. Generous enough to clear a normal encode + callback round-trip.
const DEFAULT_SLA_MINUTES = 30
// Default hard ceiling: a job the service still reports as running past this is treated as
// wedged and failed, so an upload can never be stuck forever even if the service is too.
const DEFAULT_MAX_MINUTES = 120
const DEFAULT_INTERVAL_MINUTES = 5
// Page size for the per-sweep scan.
const DEFAULT_BATCH = 100
// Safety ceiling on rows examined per sweep, so one pass can't run unbounded on a pathologic
// backlog. We page through the whole stuck set up to this; hitting it is logged, not silent.
const DEFAULT_MAX_SCAN = 1000

// Redis key holding the (createdAt, id) cursor to resume from on the next sweep — the fairness
// mechanism that keeps a backlog larger than maxScan from starving newer rows (see the sweep
// loop below). Stored on the sweep's own IORedis connection; losing it just restarts from oldest.
const RESUME_CURSOR_KEY = 'encodingSweeper:resumeCursor'

export type SweepSummary = {
  scanned: number
  recovered: number
  failed: number
  pending: number
  // Selected as stuck but already terminal by the time we went to fail it (a callback won
  // the race) — left as-is, not clobbered.
  raced: number
  errored: number
}

/**
 * One sweep pass. Exported (and side-effect free beyond the DB/service calls) so it can be
 * unit-tested without standing up the BullMQ worker.
 */
export const sweepStuckUploads = async (): Promise<SweepSummary> => {
  const summary: SweepSummary = {
    scanned: 0,
    recovered: 0,
    failed: 0,
    pending: 0,
    raced: 0,
    errored: 0,
  }

  const slaMinutes = positiveEnvNumber(
    process.env.ENCODE_SWEEP_SLA_MINUTES,
    DEFAULT_SLA_MINUTES
  )
  const maxMinutes = positiveEnvNumber(
    process.env.ENCODE_SWEEP_MAX_MINUTES,
    DEFAULT_MAX_MINUTES
  )
  const pageSize = positiveEnvNumber(
    process.env.ENCODE_SWEEP_BATCH,
    DEFAULT_BATCH
  )
  const maxScan = positiveEnvNumber(
    process.env.ENCODE_SWEEP_MAX_SCAN,
    DEFAULT_MAX_SCAN
  )

  const now = Date.now()
  const slaThreshold = new Date(now - slaMinutes * 60_000)
  const maxThreshold = new Date(now - maxMinutes * 60_000)

  // Re-evaluate the gating Post/Track. Upload.setStatus already fans out on terminal
  // transitions (PROCESSED and FAILED), but failIfStillStuck below writes FAILED via
  // updateMany — a compare-and-set that bypasses setStatus — so it must re-check the parent
  // itself. refreshStatus is conservative — it promotes to READY only when a sibling is
  // PROCESSED and no upload is still nonterminal — so calling it after a failure is safe.
  const refreshParent = async (upload: {
    postId: string | null
    trackId: string | null
  }) => {
    if (upload.postId) {
      const post = await Post.post({ id: upload.postId })
      if (post) await Post.refreshStatus(post)
    } else if (upload.trackId) {
      const track = await Track.track({ id: upload.trackId })
      if (track) await Track.refreshStatus(track)
    }
  }

  // Compare-and-set terminal write: only fail a row that is STILL non-terminal, so a callback
  // landing between our status poll and this write isn't overwritten (which would hide a
  // successfully-encoded asset). Returns false when the row already went terminal.
  const failIfStillStuck = async (
    upload: { id: string; postId: string | null; trackId: string | null },
    reason: string
  ): Promise<boolean> => {
    const { count } = await db.upload.updateMany({
      where: { id: upload.id, status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'FAILED', error: reason },
    })
    if (count === 0) return false
    await refreshParent(upload)
    return true
  }

  // Page through the stuck set with a compound (createdAt, id) keyset cursor. createdAt alone
  // isn't unique — it's millisecond precision, so a bulk/multi upload can put a whole page on the
  // same value — and a `createdAt > cursor` filter would then skip every same-millisecond row
  // that didn't fit the previous page. Ordering and the cursor both break ties on the unique id,
  // so no row is ever skipped within a run.
  //
  // Fairness across capped runs: resume where the last sweep stopped (persisted in Redis) rather
  // than always rescanning the oldest maxScan rows. When a run reaches the end of the stuck set
  // it clears the cursor so the next run wraps back to the oldest row; when it stops at the
  // maxScan cap it saves the cursor so the next run advances to the next window. That guarantees
  // every eligible row is eventually visible even if the oldest maxScan stay nonterminal.
  // Best-effort: a missing/unreadable cursor just starts from the oldest row.
  let cursor: { createdAt: Date; id: string } | null = null
  try {
    const saved = await connection.get(RESUME_CURSOR_KEY)
    if (saved) {
      const parsed = JSON.parse(saved)
      cursor = { createdAt: new Date(parsed.createdAt), id: parsed.id }
    }
  } catch (err) {
    logger.warn(
      { module: 'encodingSweeper', err },
      'could not read sweep resume cursor; starting from the oldest row'
    )
  }

  let reachedEnd = false
  while (summary.scanned < maxScan) {
    const take = Math.min(pageSize, maxScan - summary.scanned)

    // Stuck = non-terminal and untouched since before the SLA. updatedAt is auto-bumped on
    // every status transition; fall back to createdAt for any legacy row whose updatedAt is
    // null so it can't escape the sweep.
    const page = await db.upload.findMany({
      where: {
        deletedAt: null,
        status: { in: ['PENDING', 'PROCESSING'] },
        AND: [
          {
            OR: [
              { updatedAt: { lt: slaThreshold } },
              { updatedAt: null, createdAt: { lt: slaThreshold } },
            ],
          },
          // Keyset: everything strictly after the (createdAt, id) of the last row seen.
          ...(cursor
            ? [
                {
                  OR: [
                    { createdAt: { gt: cursor.createdAt } },
                    { createdAt: cursor.createdAt, id: { gt: cursor.id } },
                  ],
                },
              ]
            : []),
        ],
      },
      select: {
        id: true,
        status: true,
        postId: true,
        trackId: true,
        createdAt: true,
        updatedAt: true,
      },
      take,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })

    if (page.length === 0) {
      reachedEnd = true
      break
    }
    summary.scanned += page.length
    const lastRow = page[page.length - 1]
    cursor = { createdAt: lastRow.createdAt, id: lastRow.id }

    for (const upload of page) {
      try {
        const job = await getJobStatus(upload.id)

        // No record on the service → the encode was never accepted or was garbage-collected.
        // It will never call back; fail it so the gating Post/Track stops waiting.
        if (!job) {
          if (
            await failIfStillStuck(upload, 'encode job not found on service')
          ) {
            summary.failed += 1
            // Distinct, independently-alertable signal. Usually a never-accepted enqueue,
            // but it can also be a SUCCEEDED job evicted from the queue before this sweep
            // reconciled it — in which case we just failed a good asset. A healthy soak's
            // rate here is ~0, so any occurrence warrants a look (alert on this line).
            logger.warn(
              {
                module: 'encodingSweeper',
                event: 'encode_job_not_found',
                uploadId: upload.id,
              },
              'failed stuck upload: encode job not found on service'
            )
          } else {
            summary.raced += 1
          }
          continue
        }

        // Terminal on the service → drive the upload to match (recover the manifest on
        // success, mark FAILED on failure) through the same path the webhook uses.
        if (job.status === 'SUCCEEDED' || job.status === 'FAILED') {
          const status = await reconcileUploadTerminalResult({
            uploadId: upload.id,
            upload,
            // job.status is narrowed to the terminal union here, but the object's declared
            // type isn't — hand reconcile an explicit TerminalJobResult.
            result: {
              status: job.status,
              error: job.error,
              manifest: job.manifest,
            },
          })
          if (status === 'PROCESSED') {
            summary.recovered += 1
          } else if (status === 'FAILED') {
            // reconcile's terminal CAS already fans out to the parent; refresh again defensively
            // (idempotent) so the gating Post/Track is re-checked even if that fan-out ever changes.
            summary.failed += 1
            await refreshParent(upload)
          } else {
            // NOOP: the upload went terminal between our poll and reconcile's compare-and-set (a
            // callback, or a prior sweep, won). Not our transition — count it as raced and leave
            // the winning terminal state (and its parent) untouched.
            summary.raced += 1
          }
          continue
        }

        // Still PENDING/RUNNING on the service: a callback is presumably still coming, so
        // leave it — unless it has blown past the hard ceiling, in which case treat it as
        // wedged and fail it so it can't stay stuck indefinitely.
        const effectiveAt = upload.updatedAt ?? upload.createdAt
        if (effectiveAt < maxThreshold) {
          if (
            await failIfStillStuck(upload, `encode exceeded ${maxMinutes}m SLA`)
          ) {
            summary.failed += 1
          } else {
            summary.raced += 1
          }
        } else {
          summary.pending += 1
        }
      } catch (err) {
        // Transient service/DB error — leave the upload for the next sweep rather than
        // failing a possibly-healthy job on a blip.
        logger.warn(
          { module: 'encodingSweeper', uploadId: upload.id, err },
          'failed to reconcile stuck upload'
        )
        Sentry.captureException(err)
        summary.errored += 1
      }
    }

    // A short page means we've reached the end of the stuck set this sweep.
    if (page.length < take) {
      reachedEnd = true
      break
    }
  }

  // Persist the resume point for the next run: clear it on reaching the end (so the next run
  // wraps back to the oldest row), otherwise save the cursor so the next run advances past this
  // window. Best-effort — a failed write just means the next run restarts from the oldest row.
  try {
    if (reachedEnd || !cursor) {
      await connection.del(RESUME_CURSOR_KEY)
    } else {
      await connection.set(
        RESUME_CURSOR_KEY,
        JSON.stringify({
          createdAt: cursor.createdAt.toISOString(),
          id: cursor.id,
        })
      )
    }
  } catch (err) {
    logger.warn(
      { module: 'encodingSweeper', err },
      'could not persist sweep resume cursor'
    )
  }

  const cappedAtMaxScan = summary.scanned >= maxScan
  if (cappedAtMaxScan) {
    logger.warn(
      { module: 'encodingSweeper', maxScan, ...summary },
      'stuck-upload sweep hit max-scan cap; remaining rows deferred to the next sweep'
    )
  }

  logger.info(
    { module: 'encodingSweeper', cappedAtMaxScan, ...summary },
    'stuck-upload sweep complete'
  )
  return summary
}

export const initWorker = async () => {
  // (Re)register the repeatable sweep. Clear any existing schedule first so a changed
  // interval env takes effect instead of leaving a stale repeatable behind.
  const existing = await queue.getRepeatableJobs()
  await Promise.all(existing.map((r) => queue.removeRepeatableByKey(r.key)))

  const intervalMinutes = positiveEnvNumber(
    process.env.ENCODE_SWEEP_INTERVAL_MINUTES,
    DEFAULT_INTERVAL_MINUTES
  )
  await queue.add(
    'sweep',
    {},
    {
      repeat: { every: intervalMinutes * 60_000 },
      removeOnComplete: true,
      removeOnFail: true,
    }
  )

  const worker = new Worker<SweepJobData>(
    queueName,
    async () => {
      await sweepStuckUploads()
    },
    { connection }
  )

  return worker
}
