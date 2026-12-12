/**
 * Map a BullMQ job + state to the contract's job status. Kept Redis-free (no queue import)
 * so it's unit-testable in isolation.
 */

import type { JobStatus } from './contract'

export function mapState(state: string): JobStatus {
  switch (state) {
    case 'completed':
      return 'SUCCEEDED'
    case 'failed':
      return 'FAILED'
    case 'active':
      return 'PROCESSING'
    default:
      return 'QUEUED' // waiting, delayed, prioritized, waiting-children, unknown
  }
}

type JobLike = {
  data?: unknown
  returnvalue?: unknown
  failedReason?: string | null
}

/**
 * Status to report for a job. A job that FAILED after persisting a manifest encoded fine —
 * only delivery failed — so report it SUCCEEDED (mirrors the worker suppressing the FAILED
 * callback in that case), or a poller / duplicate-enqueuer would mark a good upload broken.
 */
export function describeJob(
  job: JobLike,
  state: string
): { status: JobStatus; manifest?: unknown; error?: string | null } {
  const manifest =
    (job.data as { manifest?: unknown } | undefined)?.manifest ?? job.returnvalue
  if (state === 'completed' || (state === 'failed' && manifest)) {
    return { status: 'SUCCEEDED', manifest: manifest ?? null }
  }
  if (state === 'failed') {
    // Never surface job.failedReason to the caller: for an encode failure it carries the raw
    // ffmpeg stderr — source bucket/key, storage endpoint/region, scratch paths — the exact
    // internal detail the FAILED callback deliberately reduces to a generic reason. Mirror
    // that here; the full reason stays in the worker's job_attempt_failed log for ops.
    return { status: 'FAILED', error: 'encode failed' }
  }
  return { status: mapState(state) }
}
