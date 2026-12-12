/**
 * Atomic tenant/jobId reservation. The round-4 reservation was a
 * non-atomic sequence — `Job.fromId` → snapshot lookup → `enqueueEncode` — and a retained BullMQ job
 * could vanish between the check and the add, letting a second run slip through whose later `SET NX`
 * snapshot write couldn't replace the first run's record. This replaces that with ONE atomic Redis
 * primitive: `SET key token NX EX`, acquired BEFORE enqueue.
 *
 * The simplifying beta contract: while a reservation exists for a tenant-scoped jobId, that jobId is
 * unavailable for ALL new encodes under that tenant (managed, external destination, callback or
 * polling). The reservation is keyed by the SAME `internalJobId` namespace as the BullMQ id + the
 * snapshot, so it is tenant-isolated by construction (a cross-tenant caller computes a different key
 * and can neither read nor collide with another tenant's reservation).
 *
 * Consistency with the snapshot: a MANAGED reservation's TTL covers `objectTtl + grace` (the snapshot
 * lifetime) PLUS a completion allowance, because the snapshot's expiry is anchored at COMPLETION
 * (enqueue + up to the allowance) while the reservation is set at ENQUEUE. So the reservation reliably
 * OUTLIVES the snapshot — "no reservation" therefore implies "no live snapshot", which is exactly why
 * the atomic reservation alone is a sufficient reuse gate (no second, racy snapshot lookup needed).
 *
 * No new database, no new service: one short-lived string key per in-flight/retained jobId in the
 * Redis the queue already uses.
 */

import { createHash } from 'node:crypto'

import IORedis from 'ioredis'

import { internalJobId } from './auth'
import { config } from './config'
import type { NormalizedEncodeRequest } from './contract'
import { effectiveEncoderOptions } from './encoders'
import type { CallerIdentity } from './identityCache'
import { SNAPSHOT_TTL_GRACE_SECONDS } from './snapshot'

const ONE_DAY = 24 * 60 * 60
// A bound on enqueue→completion, so a MANAGED reservation reliably outlives the snapshot (whose
// expiry anchors at completion). Media jobs finish in minutes; 6h absorbs a large queue backlog and
// the (attempts × ffmpeg timeout) worst case with headroom. objectTtl (days) dominates, so this is a
// small addition to a key that is a few dozen bytes.
const RESERVATION_COMPLETION_ALLOWANCE_SECONDS = 6 * 60 * 60

/** `mes:reservation:{enc(account)/enc(product)/jobId}` — the SAME tenant/job namespace as the BullMQ
 *  id and the snapshot, so the reservation is tenant-isolated and cannot collide across products. */
function reservationKey(identity: CallerIdentity, jobId: string): string {
  return `mes:reservation:${internalJobId(identity, jobId)}`
}

// Lazily-created connection (bounded retries + command timeout), used only by the API (enqueue).
let client: IORedis | null = null
function redis(): IORedis {
  if (!client) client = new IORedis(config.redisUrl, { maxRetriesPerRequest: 3, commandTimeout: 5000 })
  return client
}

/** Test/shutdown seam. */
export async function closeReservationConnection(): Promise<void> {
  if (client) {
    const c = client
    client = null
    await c.quit()
  }
}

/** Reservation TTL. Managed → objectTtl + grace + completion allowance (outlives the snapshot);
 *  non-managed → the BullMQ completed-retention window (~24h — its idempotency window). */
export function reservationTtlSeconds(managed: boolean): number {
  return managed
    ? config.scratch.objectTtlSeconds + SNAPSHOT_TTL_GRACE_SECONDS + RESERVATION_COMPLETION_ALLOWANCE_SECONDS
    : ONE_DAY
}

/**
 * A stable fingerprint of the run, stored as the reservation value + on the snapshot. Two POSTs with
 * the SAME normalized request (a legitimate client retry) share it → an idempotent `match`; a
 * DIFFERENT request reusing the same jobId gets a different token → a `conflict` (409). Built from the
 * fields that define the encode, in a fixed order (not raw whole-object JSON, so cosmetic key-order
 * differences don't cause a false conflict).
 */
export function reservationRunToken(identity: CallerIdentity, normalized: NormalizedEncodeRequest): string {
  const material = [
    internalJobId(identity, normalized.jobId),
    normalized.contentType,
    normalized.source.bucket,
    normalized.source.key,
    normalized.destination.bucket,
    normalized.destination.prefix,
    normalized.caller,
    // Canonical EFFECTIVE outputs (defaults applied for the request's media kind), not the raw wire
    // shape, so a re-POST that spells out the defaults an earlier one omitted still matches.
    JSON.stringify(effectiveEncoderOptions(normalized.contentType, normalized.outputs)),
    normalized.callback?.url ?? '',
    String(normalized.privacy?.retainSource ?? true),
  ].join(' ')
  return createHash('sha256').update(material).digest('hex')
}

export type ReservationOutcome = 'acquired' | 'match' | 'conflict'

// Atomic acquire: SET NX; if it didn't set, the key exists — return `match` when its token equals ours
// (a legitimate retry of the same request) or `conflict` otherwise (a different run reusing the id).
// One EVAL, so the acquire + token comparison can't race a concurrent writer or an expiry.
const ACQUIRE_LUA = `
local ok = redis.call('SET', KEYS[1], ARGV[1], 'NX', 'EX', tonumber(ARGV[2]))
if ok then return 'acquired' end
if redis.call('GET', KEYS[1]) == ARGV[1] then return 'match' end
return 'conflict'
`

export async function acquireReservation(
  identity: CallerIdentity,
  jobId: string,
  token: string,
  ttlSeconds: number
): Promise<ReservationOutcome> {
  const res = await redis().eval(ACQUIRE_LUA, 1, reservationKey(identity, jobId), token, String(ttlSeconds))
  return res as ReservationOutcome
}

// Atomic compare-and-delete: release ONLY our own reservation (token match) — never another run's.
const RELEASE_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
`

/** Release a reservation we just acquired, when enqueue fails before the work is accepted. Best-effort
 *  and token-guarded, so it can never delete a different run's reservation. */
export async function releaseReservation(identity: CallerIdentity, jobId: string, token: string): Promise<void> {
  await redis().eval(RELEASE_LUA, 1, reservationKey(identity, jobId), token)
}

/** The current reservation token for a tenant/jobId, or null. Used by polling to refuse serving a
 *  snapshot whose run token no longer matches the live reservation (defense in depth). */
export async function readReservationToken(identity: CallerIdentity, jobId: string): Promise<string | null> {
  return redis().get(reservationKey(identity, jobId))
}

export type ReservationExtendOutcome = 'extended' | 'kept' | 'conflict' | 'vanished'

// Atomic compare-and-EXTEND. A managed job that completes LATER than the
// enqueue completion-allowance would leave its snapshot outliving the reservation, opening a window
// where the jobId can be re-acquired while a live snapshot still exists. When the terminal snapshot is
// written we push the reservation's expiry out to the snapshot's absolute boundary — but ONLY our own
// run (token match), and only ever LATER (never shorten a reservation that already outlives the
// target, never move another run's). `vanished` (key gone) and `conflict` (a different token owns it)
// are surfaced so terminal publication can fail deliberately rather than publish an orphaned snapshot.
// One EVAL so the read + compare + expire can't race a concurrent acquire/expiry. PTTL/TIME/PEXPIREAT
// are all available on the Redis BullMQ already requires (>= 6.2); no PEXPIRETIME (7.0+) dependency.
const EXTEND_LUA = `
local val = redis.call('GET', KEYS[1])
if not val then return 'vanished' end
if val ~= ARGV[1] then return 'conflict' end
local target = tonumber(ARGV[2])
local pttl = redis.call('PTTL', KEYS[1])
if pttl and pttl >= 0 then
  local t = redis.call('TIME')
  local nowMs = (tonumber(t[1]) * 1000) + math.floor(tonumber(t[2]) / 1000)
  if (nowMs + pttl) >= target then return 'kept' end
end
redis.call('PEXPIREAT', KEYS[1], target)
return 'extended'
`

/**
 * Extend OUR reservation so it expires no earlier than `expiresAtMs` (the terminal snapshot's absolute
 * expiry), closing the gap where a late completion could let the snapshot outlive its reservation
 *. Compare-and-expire on the run token: `conflict` if a different run now owns the id,
 * `vanished` if the key is gone, `kept` if it already outlives the target, `extended` otherwise. Never
 * shortens, never touches another run's key.
 */
export async function extendReservationToAtLeast(
  identity: CallerIdentity,
  jobId: string,
  token: string,
  expiresAtMs: number
): Promise<ReservationExtendOutcome> {
  const res = await redis().eval(
    EXTEND_LUA,
    1,
    reservationKey(identity, jobId),
    token,
    String(Math.ceil(expiresAtMs))
  )
  return res as ReservationExtendOutcome
}
