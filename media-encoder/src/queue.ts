/**
 * BullMQ queue on the service's own Redis. The BullMQ job id is the caller-supplied `jobId`
 * namespaced by resolved identity (auth.internalJobId), which makes enqueue idempotent PER
 * PRODUCT (a repeat jobId from the same product returns the existing job; the same jobId from
 * another product is an independent job).
 */

import { Queue } from 'bullmq'
import IORedis from 'ioredis'

import { internalJobId } from './auth'
import { config, QUEUE_NAME } from './config'
import type { NormalizedEncodeRequest, Manifest } from './contract'
import type { CallerIdentity } from './identityCache'
import type { JobMeasures } from './metering'

/**
 * The internal job envelope: the NORMALIZED request (caller + destination already concrete —
 * defaults resolved at the edge, so the worker never re-derives one) plus server-stamped fields.
 * `attribution` is the identity RESOLVED FROM THE CREDENTIAL at enqueue (never the body's `caller`
 * string), stamped so the worker can meter without re-authing. `managedDestination` marks a job
 * whose output lives in managed scratch, so the jobs path knows to presign + enrich;
 * absent on retained older jobs => treated as false => byte-identical behavior. `manifest` +
 * `measures` are added by the worker after a successful encode (see worker.ts) — persisted
 * together so a delivery-retry completion still meters the real encode cost. All optional because
 * pre-deploy jobs lack them.
 */
export type EncodeJobData = NormalizedEncodeRequest & {
  attribution?: CallerIdentity
  managedDestination?: boolean
  manifest?: Manifest
  measures?: JobMeasures
  /** The IMMUTABLE terminal completion timestamp for a managed job, stamped once (with the manifest)
   *  on the first successful attempt and reused by every retry, so `managedExpiresAt` never drifts to
   *  retry wall time. Absent on non-managed and pre-round-4 jobs. */
  managedCompletedAt?: string
  /** The reservation run token this job was enqueued under, carried so the worker can stamp it onto
   *  the durable snapshot. Absent on non-managed / pre-round-5 jobs. */
  runToken?: string
  /** Transport that initiated the encode : a metering label the worker reads for
   *  the usage event's `via`. NOT part of the reservation fingerprint — transport choice never
   *  changes idempotency. Absent on HTTP (defaults to 'http') and older jobs. */
  via?: 'http' | 'mcp'
}

/** Worker (blocking BRPOPLPUSH) connections require `maxRetriesPerRequest: null`. */
export function createWorkerConnection(): IORedis {
  return new IORedis(config.redisUrl, { maxRetriesPerRequest: null })
}

/**
 * Producer connection for the API. Bounded retries + a command timeout so `/v1/encode`
 * and `/v1/jobs` fail fast when Redis is down instead of hanging the caller (which would
 * otherwise block until the client's request timeout).
 */
export function createProducerConnection(): IORedis {
  return new IORedis(config.redisUrl, {
    maxRetriesPerRequest: 3,
    commandTimeout: 5000,
  })
}

const ONE_DAY = 60 * 60 * 24
const SEVEN_DAYS = ONE_DAY * 7

/**
 * BullMQ retention is OPERATIONAL cleanup only — deliberately NOT the customer-facing durability
 * mechanism. The managed ~72h poll promise is upheld by the durable per-job
 * snapshot (snapshot.ts), a dedicated TTL-bound record independent of BullMQ's completed-set
 * cleanup; polling reads THAT as the terminal authority. So these stay at the prior operational
 * defaults, uniform whether or not managed scratch is enabled:
 *
 *  - This also sidesteps the reported hazard directly: BullMQ applies the FINISHING job's
 *    `removeOnComplete` to the SHARED completed set, and jobs ALREADY in Redis keep their old
 *    policy — so a legacy job completing could evict a managed job from the completed set. Because
 *    the snapshot (not the completed set) backs the poll, that eviction is now harmless.
 *  - Idempotency on the caller-supplied jobId is bounded by completed retention (24h), exactly as
 *    before managed storage; the snapshot is a polling record, never an idempotency record.
 */
export const encodeQueue = new Queue<EncodeJobData>(QUEUE_NAME, {
  connection: createProducerConnection(),
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: ONE_DAY, count: 1000 },
    removeOnFail: { age: SEVEN_DAYS },
  },
})

/**
 * Live queue depth, for the worker's idle-sleep check (worker.ts).
 *
 * `delayed` and `paused` are counted alongside the obvious two: a job in exponential backoff is
 * scheduled work, and sleeping through its retry would strand it until something else woke the
 * machine. Returns explicit zeros because BullMQ omits keys for empty states, and a missing key
 * read as `undefined` would break the "is anything outstanding" sum.
 */
export async function encodeQueueCounts(): Promise<{
  waiting: number
  active: number
  delayed: number
  paused: number
}> {
  const counts = await encodeQueue.getJobCounts('waiting', 'active', 'delayed', 'paused')
  return {
    waiting: counts.waiting ?? 0,
    active: counts.active ?? 0,
    delayed: counts.delayed ?? 0,
    paused: counts.paused ?? 0,
  }
}

/**
 * Sleep intent — the handshake that stops a sleeping worker and an arriving job from crossing.
 *
 * The worker cannot prove the queue is still empty at the instant Fly actually halts it: an
 * enqueue landing after the final count read sees the machine `started`, so its wake issues no
 * start, and the job is then stranded on a machine that stops a moment later.
 *
 * So the worker publishes its intent to sleep, and every wake clears it. The worker re-reads the
 * key as the LAST thing before stopping: if a wake cleared it, an enqueue crossed us and we abort
 * and resume. This narrows the race to a single Redis round trip, and it fails SAFE — a lost or
 * expired key aborts the sleep rather than permitting it.
 *
 * Short TTL so a machine killed mid-sequence cannot leave a stale key suppressing future sleeps.
 */
const SLEEP_INTENT_KEY = `${QUEUE_NAME}:sleep-intent`
const SLEEP_INTENT_TTL_SEC = 60

/** Publish intent to sleep. Returns the token to re-verify with. */
export async function markSleepIntent(token: string): Promise<void> {
  await encodeQueue.client.then((c) => c.set(SLEEP_INTENT_KEY, token, 'EX', SLEEP_INTENT_TTL_SEC))
}

/** True only if OUR intent is still standing — i.e. no wake cleared it. */
export async function sleepIntentHolds(token: string): Promise<boolean> {
  const current = await encodeQueue.client.then((c) => c.get(SLEEP_INTENT_KEY))
  return current === token
}

/** Called by every wake: cancels any in-flight sleep. Never throws — a wake must not fail on this. */
export async function clearSleepIntent(): Promise<void> {
  try {
    await encodeQueue.client.then((c) => c.del(SLEEP_INTENT_KEY))
  } catch {
    // Best effort. The worker's post-pause count re-check is the second line of defence.
  }
}

export async function enqueueEncode(
  req: NormalizedEncodeRequest,
  attribution: CallerIdentity,
  opts: { managedDestination?: boolean; runToken?: string; via?: 'http' | 'mcp' } = {}
) {
  return encodeQueue.add(
    'encode',
    {
      ...req,
      attribution,
      ...(opts.managedDestination ? { managedDestination: true } : {}),
      ...(opts.runToken ? { runToken: opts.runToken } : {}),
      ...(opts.via ? { via: opts.via } : {}),
    },
    { jobId: internalJobId(attribution, req.jobId) }
  )
}
