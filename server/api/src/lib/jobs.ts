/**
 * Enqueue-side client for the ThirdParty BullMQ queue (processed on the worker
 * machine by api/src/jobs/thirdParty.ts).
 *
 * Purpose: get third-party HTTP work (Knock, the CRM contact sync) OFF the request
 * path. A mutation does its transactional DB writes inline, enqueues the
 * third-party follow-up here, and returns. The worker owns the latency and the
 * retries.
 *
 * This module is imported by request-path services, so it must be cheap and
 * safe to import anywhere:
 *  - The Redis connection is created lazily on the first enqueue, never at
 *    import time (a service import must not open sockets, in tests least of all).
 *  - `enqueueThirdPartyJob` NEVER throws. Losing a feed notification or a CRM
 *    sync to a Redis blip is acceptable; failing the artist's mutation is not.
 *    Failures are logged and captured to Sentry, and the caller gets `false`.
 *  - The wait is capped at ENQUEUE_TIMEOUT_MS by a race, whatever Redis does —
 *    refuse, black-hole, or stall mid-handshake — so a Redis outage can never
 *    hang the request the way the old inline HTTP calls could.
 */

import { Queue } from 'bullmq'
import IORedis from 'ioredis'

import { logger } from 'src/lib/logger'
import Sentry from 'src/lib/sentry'

export const THIRD_PARTY_QUEUE = 'ThirdParty'

/**
 * The full job menu, typed at the enqueue seam so a service cannot enqueue a
 * name the worker does not process (the worker's switch covers exactly these).
 */
export type ThirdPartyJob =
  | {
      name: 'archiveFeedEvents'
      // `before` (ISO timestamp): only archive Knock messages inserted at or
      // before it — the guard for id reuse (song re-import); see
      // archiveProjectFeedEvents.
      data: {
        postId?: string
        trackId?: string
        songId?: string
        before?: string
      }
    }
  | { name: 'notifyProjectFeedEvent'; data: { projectFeedEventId: string } }
  | {
      name: 'syncArtistContact'
      data: { contactId: string; artistName?: string; deepLink?: string }
    }

// Overall budget a mutation will wait for an enqueue. The connection options
// below bound ioredis's own behavior, but they compound: a black-holed Redis
// (SYN accepted, nothing answered) costs connectTimeout per attempt, times
// maxRetriesPerRequest reconnects, before add() rejects on its own — several
// seconds. The race in enqueueThirdPartyJob is the real request-path cap; the
// add may still land after the caller stops waiting, which is harmless because
// every handler is idempotent.
const ENQUEUE_TIMEOUT_MS = 1000

let queue: Queue | null = null

const getQueue = (): Queue => {
  if (queue) return queue

  const connection = new IORedis(process.env.REDIS_URL, {
    // Fly private networking is IPv6-only; same as the sweeper's connection.
    family: 6,
    // Do not open the socket at import/first-construction — only when a job is
    // actually enqueued.
    lazyConnect: true,
    // Cleanup bounds, not the latency budget (that's the ENQUEUE_TIMEOUT_MS
    // race): stop command retries after a couple of reconnect attempts so
    // abandoned adds don't pile up behind a dead connection forever.
    maxRetriesPerRequest: 2,
    connectTimeout: 3000,
  })

  // Without an 'error' listener an ioredis connection error can crash the
  // process. Log only — the enqueue's own catch reports actionable failures,
  // and a reconnect loop must not flood Sentry.
  connection.on('error', (err) => {
    logger.warn({ module: 'jobs', err }, 'third-party queue redis error')
  })

  queue = new Queue(THIRD_PARTY_QUEUE, {
    connection,
    defaultJobOptions: {
      // Jobs are idempotent (see the worker's handlers), so retry freely:
      // 5 attempts spread over ~5s/10s/20s/40s rides out a normal third-party
      // blip; a job that exhausts them lands in the worker's 'failed' handler
      // (Sentry + pino).
      attempts: 5,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: true,
      // Keep a bounded window of failures inspectable in Redis.
      removeOnFail: 1000,
    },
  })
  return queue
}

/**
 * Enqueue a third-party job. Never throws; returns whether the enqueue landed.
 */
export const enqueueThirdPartyJob = async (
  job: ThirdPartyJob
): Promise<boolean> => {
  try {
    const add = getQueue().add(job.name, job.data)
    // If the timeout wins the race, the add's eventual rejection must not
    // surface as an unhandled rejection and crash the process; the connection
    // 'error' listener already logs the underlying cause.
    add.catch(() => {})

    let timer: NodeJS.Timeout
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new Error(`enqueue timed out after ${ENQUEUE_TIMEOUT_MS}ms`)
          ),
        ENQUEUE_TIMEOUT_MS
      )
    })
    try {
      await Promise.race([add, timedOut])
    } finally {
      clearTimeout(timer)
    }
    return true
  } catch (err) {
    logger.error(
      { module: 'jobs', jobName: job.name, jobData: job.data, err },
      'failed to enqueue third-party job'
    )
    Sentry.captureException(err)
    return false
  }
}
