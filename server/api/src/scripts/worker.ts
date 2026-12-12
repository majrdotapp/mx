import jobs from 'src/jobs/**/*.{js,ts}'

import { flushLogs, logger } from 'src/lib/logger'
import Sentry from 'src/lib/sentry'

export default async () => {
  logger.info({ name: 'worker' }, 'Starting worker...')

  const failed: string[] = []

  for (const key of Object.keys(jobs)) {
    const job = jobs[key]

    // The glob import pulls in every module under src/jobs, including colocated test
    // files and shared helpers. Only modules that export an initWorker() are runnable
    // queues; skip the rest so they can't crash worker startup.
    if (!job || typeof job.initWorker !== 'function') {
      continue
    }

    const { initWorker, queueName } = job

    logger.info(`Listening for jobs on ${queueName} queue...`)
    // Await + capture: initWorker is async (it registers BullMQ repeatables over Redis).
    // A rejected registration — e.g. a Redis blip at boot — was previously swallowed by the
    // fire-and-forget call, leaving a queue silently unregistered while the process stayed
    // up: exactly how the encodingSweeper backstop could die quietly. Capture each failure
    // for visibility, then fail the process below so it can't run half-initialized.
    try {
      await initWorker()
    } catch (err) {
      logger.error(
        { name: 'worker', queueName, err },
        `failed to initialize ${queueName} worker`
      )
      Sentry.captureException(err)
      failed.push(queueName)
    }
  }

  // Attempt every queue first (so the logs/Sentry show all failures), then crash if any
  // failed. A worker that stays alive with a queue unregistered silently recreates the
  // stuck-upload blind spot; exiting non-zero lets the Fly supervisor restart and retry
  // registration from a clean slate (docker/worker.js does not catch this rejection).
  if (failed.length > 0) {
    // Deliver the failure logs to PostHog before crashing: the sink exports
    // per-record without blocking logger.error(), so an immediate throw could
    // otherwise exit before they're sent. Bounded and a no-op when disabled.
    await flushLogs()
    throw new Error(`worker initialization failed for: ${failed.join(', ')}`)
  }
}
