/**
 * ThirdParty queue worker — processes the third-party HTTP work that used to
 * run inline on the request path (enqueued via src/lib/jobs.ts):
 *
 *  - archiveFeedEvents: Knock feed cleanup after a post/track/song delete
 *    (up to 50 sequential Knock pages — the multi-second tail deletes used to
 *    carry).
 *  - notifyProjectFeedEvent: the What's New Knock trigger after a publish
 *    (used to run synchronously on the encoding-callback path).
 *  - syncArtistContact: the contact sync after an artist signup. Named for
 *    what it does, not for who receives it: the job name is part of the queue's
 *    payload contract, so in-flight jobs outlive any change of provider.
 *
 * All handlers are safe to re-run (see each handler's doc comment), so BullMQ
 * retries freely on failure. Nothing here needs strict ordering.
 *
 * Loaded by api/src/scripts/worker.ts via its jobs glob; only initWorker runs
 * on the worker machine. Follows the encodingSweeper module's connection and
 * error-visibility conventions.
 */

import { Worker } from 'bullmq'
import IORedis from 'ioredis'

import { THIRD_PARTY_QUEUE } from 'src/lib/jobs'
import type { ThirdPartyJob } from 'src/lib/jobs'
import { archiveProjectFeedEvents } from 'src/lib/knockFeed'
import { logger } from 'src/lib/logger'
import Sentry from 'src/lib/sentry'
import { syncArtistContact } from 'src/services/contacts/contacts'
import { notifyProjectFeedEvent } from 'src/services/projectFeedEvents/projectFeedEvent'

export const queueName = THIRD_PARTY_QUEUE

// Hard ceiling per job — a backstop for the WHOLE job, not the bound on any one request.
//
// The individual requests are bounded at the client now: src/lib/axios sets a 10s default,
// src/lib/knock sets its own 10s on the SDK's internal instance, and
// mediaEncoding passes 10s explicitly, and resendContact inherits that default. That is what
// actually stops a hung socket
// accumulating, and it matters because the race below does not cancel anything: if
// this ceiling fired while a request was still open, the abandoned request would keep running
// outside the worker's concurrency limit. With per-request deadlines it cannot stay open.
//
// This ceiling still earns its place for a job that is slow in aggregate rather than stuck on one
// call — a 50-page Knock archive is 50 short requests, and 120s is generous for all of them.
const JOB_TIMEOUT_MS = 120_000

/**
 * Dispatch one job to its handler. Exported so it can be unit-tested without
 * standing up the BullMQ worker. Throws on unknown names — that means an
 * enqueue site and this switch have drifted, and the job must land in the
 * failed set (visible) rather than complete as a silent no-op.
 */
export const processThirdPartyJob = async (job: {
  name: string
  data: unknown
}) => {
  // Cast once, then narrow via the `name` discriminant so each handler gets
  // its own data type.
  const typed = job as ThirdPartyJob
  switch (typed.name) {
    case 'archiveFeedEvents':
      return archiveProjectFeedEvents(typed.data)
    case 'notifyProjectFeedEvent':
      return notifyProjectFeedEvent(typed.data)
    case 'syncArtistContact':
      return syncArtistContact(typed.data)
    default:
      throw new Error(
        `unknown third-party job: ${(typed as { name: string }).name}`
      )
  }
}

/**
 * Run one job under the timeout. Exported for tests; the worker's processor.
 * A timeout rejects the job into BullMQ's normal failed/retry path (handlers
 * are idempotent, so the retry is safe even if the hung call eventually
 * completed server-side).
 */
export const runThirdPartyJob = async (
  job: { name: string; data: unknown },
  timeoutMs = JOB_TIMEOUT_MS
) => {
  const work = processThirdPartyJob(job)
  // If the timeout wins the race, the abandoned handler's eventual rejection
  // must not surface as an unhandled rejection and crash the worker; the
  // handler/axios layers already log their own failures.
  work.catch(() => {})

  let timer: NodeJS.Timeout
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `third-party job ${job.name} timed out after ${timeoutMs}ms`
          )
        ),
      timeoutMs
    )
  })
  try {
    return await Promise.race([work, timedOut])
  } finally {
    clearTimeout(timer)
  }
}

export const initWorker = async () => {
  const connection = new IORedis(process.env.REDIS_URL, {
    family: 6,
    // BullMQ blocking connections must not abandon commands on reconnect.
    maxRetriesPerRequest: null,
  })

  // Same rationale as the sweeper: without an 'error' listener an ioredis error
  // can crash the process, and a wedged Redis would silently stop the queue.
  // Log every error; Sentry only once per outage to avoid reconnect-loop spam.
  let redisErrorReported = false
  connection.on('error', (err) => {
    logger.error({ module: 'thirdParty', err }, 'worker redis connection error')
    if (!redisErrorReported) {
      redisErrorReported = true
      Sentry.captureException(err)
    }
  })
  connection.on('ready', () => {
    redisErrorReported = false
  })

  const worker = new Worker(queueName, (job) => runThirdPartyJob(job), {
    connection,
    // Jobs are independent (nothing here needs ordering — see the module doc),
    // so let a few run in parallel: one slow third party must not serialize
    // the rest of the queue behind it.
    concurrency: 5,
  })

  // Failure visibility: log every failed attempt; capture to Sentry once, when
  // the retries are exhausted (attempts come from the enqueue side's
  // defaultJobOptions), so one flaky delivery doesn't file five events.
  worker.on('failed', (job, err) => {
    const attemptsMade = job?.attemptsMade ?? 0
    const maxAttempts = job?.opts?.attempts ?? 1
    const exhausted = attemptsMade >= maxAttempts
    logger.error(
      {
        module: 'thirdParty',
        jobName: job?.name,
        jobData: job?.data,
        attemptsMade,
        maxAttempts,
        exhausted,
        err,
      },
      'third-party job failed'
    )
    if (exhausted) {
      Sentry.captureException(err)
    }
  })

  return worker
}
