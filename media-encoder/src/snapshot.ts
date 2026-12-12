/**
 * Durable managed-job polling record (managed storage). The customer promise for a
 * managed job is "poll GET /v1/jobs/{id} and retrieve your outputs until they expire (~72h)". That
 * promise must NOT ride on BullMQ's completed-set cleanup: BullMQ retains completed jobs for
 * operational cleanup only (24h/1000), and — critically — the FINISHING job's `removeOnComplete`
 * trims the SHARED completed set, so an already-queued legacy job completing can evict a managed
 * job before its objects are gone. So we persist a small, TTL-bound TERMINAL SNAPSHOT in the same
 * Redis, keyed by tenant+job identity, and treat IT as the polling authority for a terminal managed
 * job (operations.getEncodingJob). BullMQ stays the execution-state source for ACTIVE jobs only.
 *
 * No new database, no new service: this is one string key per managed terminal job in the Redis the
 * queue already uses.
 *
 * Tenancy: the key embeds the SAME `internalJobId` namespace (enc(account)/enc(product)/jobId) the
 * BullMQ job uses, so a poll can only ever read its OWN tenant's snapshot — a cross-tenant poll
 * computes a different key and misses, never revealing whether another tenant's snapshot exists.
 *
 * Expiry: `managedExpiresAt` is the ONE authoritative object-expiry timestamp — completion time +
 * SCRATCH_OBJECT_TTL_SECONDS — stamped once at the first write and never moved (NX; polls never
 * write). It is the value every output's `objectExpiresAt` reports, and the boundary polling
 * refuses to mint URLs past. The Redis key is given a small grace
 * beyond that so the record OUTLIVES the objects just long enough to answer `410 Gone` after
 * expiry instead of collapsing to a 404 the moment the objects (and the BullMQ job) are gone.
 */

import IORedis from 'ioredis'

import { internalJobId } from './auth'
import { config } from './config'
import type { Manifest } from './contract'
import type { CallerIdentity } from './identityCache'
import { logEvent } from './logging'

/** Bumped if the persisted shape changes; a reader that sees a different (or missing) version
 *  treats the record as absent rather than misreading a foreign/old value. */
const SNAPSHOT_VERSION = 1 as const

/**
 * How long the snapshot record outlives the objects it describes. `managedExpiresAt` (= objects'
 * real deletion boundary) is the customer-facing expiry; the Redis key lives `objectTtl + grace`
 * so a poll in the window AFTER expiry still finds the record and returns a deliberate `410 Gone`
 * (not a 404). Bounded and small — the record is a few hundred bytes.
 */
export const SNAPSHOT_TTL_GRACE_SECONDS = 24 * 60 * 60

/** FAILED-snapshot retention: no outputs to keep alive, so this is failure-metadata retention only.
 *  Kept consistent with the BullMQ failed-job window (removeOnFail age) so the two expire together —
 *  a poll reports FAILED for as long as EITHER exists, then a deliberate 404, with no oscillation
 *. */
const FAILED_SNAPSHOT_TTL_SECONDS = 7 * 24 * 60 * 60

/** The persisted terminal record. Compact by design: enough to answer a poll (status + manifest +
 *  where the objects live + when they expire) with no second lookup, and nothing more. */
export interface ManagedSnapshot {
  v: typeof SNAPSHOT_VERSION
  /** The caller-facing jobId (not the internal namespaced id). */
  jobId: string
  account: string
  product: string
  status: 'SUCCEEDED' | 'FAILED'
  /** The rendition manifest (SUCCEEDED) — enough to recreate primaryPlayback + poster. Null for a
   *  terminal FAILED job. */
  manifest: Manifest | null
  /** Where the managed outputs live, so polling can list+presign WITHOUT the BullMQ job (which may
   *  have been evicted by operational cleanup). */
  destination: { bucket: string; prefix: string }
  /** The ONE authoritative object-expiry (ISO). Every output's `objectExpiresAt`, and the boundary
   *  past which polling returns 410 and mints no URL. Set once; never moved. (Informational for a
   *  FAILED snapshot — a FAILED poll branches on status before any expiry rule.) */
  managedExpiresAt: string
  /** The run token (reservation fingerprint) that produced this record. Polling refuses to serve a
   *  snapshot whose token no longer matches the live reservation. Optional for
   *  compatibility with any pre-round-5 record. */
  runToken?: string
  /** Terminal error for a FAILED job (already reduced to a generic reason; never raw stderr). */
  error?: string | null
}

/** `mes:managed:{enc(account)/enc(product)/jobId}` — the SAME namespace as the BullMQ job id, so
 *  the snapshot is tenant-isolated by construction (a cross-tenant poll can't compute this key). */
function snapshotKey(identity: CallerIdentity, jobId: string): string {
  return `mes:managed:${internalJobId(identity, jobId)}`
}

// Lazily-created connection (bounded retries + command timeout, like the queue producer): a poll or
// a worker snapshot write must fail fast if Redis is unreachable, not hang the caller.
let client: IORedis | null = null
function redis(): IORedis {
  if (!client) {
    client = new IORedis(config.redisUrl, { maxRetriesPerRequest: 3, commandTimeout: 5000 })
  }
  return client
}

/** Test/shutdown seam: close and drop the lazy connection. */
export async function closeSnapshotConnection(): Promise<void> {
  if (client) {
    const c = client
    client = null
    await c.quit()
  }
}

/** `managedExpiresAt` derived from the IMMUTABLE completion time + the authoritative object TTL.
 *  Exported so the worker and tests derive it identically. */
export function managedExpiresAtFrom(managedCompletedAt: string): string {
  return new Date(Date.parse(managedCompletedAt) + config.scratch.objectTtlSeconds * 1000).toISOString()
}

/** Thrown when a (delayed) snapshot write happens after the managed lifetime is already exhausted —
 *  publishing a "success" then would advertise outputs whose lifecycle has elapsed. The worker lets
 *  this fail the attempt deliberately rather than serve dead URLs. */
export class ManagedLifetimeExhaustedError extends Error {}

export type WriteManagedSnapshotInput = {
  identity: CallerIdentity
  jobId: string
  status: 'SUCCEEDED' | 'FAILED'
  manifest: Manifest | null
  destination: { bucket: string; prefix: string }
  /** The IMMUTABLE terminal completion timestamp (fixed once in the BullMQ job data on the first
   *  attempt; retries reuse it). `managedExpiresAt` derives from THIS, never from retry wall time,
   *  so a delayed retry can't advertise availability beyond the objects' real lifecycle. */
  managedCompletedAt: string
  /** The run token (reservation fingerprint) for this run — persisted so polling can refuse a stale
   *  snapshot whose token no longer matches the live reservation. */
  runToken?: string
  error?: string | null
}

/**
 * Persist the terminal snapshot. Called by the worker BEFORE terminal success becomes externally
 * observable (before the completion callback and before the job is marked complete), so a poll can
 * never observe a managed success with no retrievable result.
 *
 * SUCCEEDED: expiry is anchored to `managedCompletedAt` (immutable): `managedExpiresAt =
 * managedCompletedAt + objectTtl`, and the Redis TTL is `managedExpiresAt + grace − now` — so a
 * delayed retry expires the record at the SAME absolute boundary rather than resetting a full new
 * duration. If the lifetime is already exhausted at write time, we throw
 * `ManagedLifetimeExhaustedError` instead of publishing a live-looking record.
 *
 * FAILED: there are no outputs to keep alive, so expiry rules don't apply — the record is
 * failure-metadata only, kept for `FAILED_SNAPSHOT_TTL_SECONDS` (~the BullMQ failed-job window) so a
 * poll reports FAILED consistently until it 404s, never oscillating through 410.
 *
 * Idempotency + no-TTL-extension: written with SET … NX EX. The FIRST successful write wins; a
 * duplicate terminal completion or a delivery-retry re-invocation is a no-op (the key already
 * exists), so neither the expiry nor the TTL is ever moved. A Redis error THROWS so the worker
 * retries idempotently rather than reporting a success it can't back with a record.
 *
 * Returns the record's ABSOLUTE Redis expiry (ms since epoch) so the worker can align the matching
 * reservation to it — the reservation must expire no earlier than the snapshot, or a late completion
 * opens a reuse window. For SUCCEEDED that boundary is anchored to the
 * immutable completion time (`managedExpiresAt + grace`), so it is identical on every retry; for
 * FAILED it is the bounded failure-metadata window from now.
 */
export async function writeManagedSnapshot(input: WriteManagedSnapshotInput): Promise<number> {
  const managedExpiresAt = managedExpiresAtFrom(input.managedCompletedAt)
  const managedExpiresMs = Date.parse(managedExpiresAt)
  const nowMs = Date.now()

  let ttl: number
  let expiresAtMs: number
  if (input.status === 'SUCCEEDED') {
    if (nowMs >= managedExpiresMs) {
      throw new ManagedLifetimeExhaustedError(
        `managed lifetime elapsed for ${input.jobId} (completed ${input.managedCompletedAt})`
      )
    }
    // Absolute boundary anchored to the ORIGINAL completion (+ grace), NOT a fresh full duration — a
    // delayed retry expires the record at the SAME instant rather than extending it.
    expiresAtMs = managedExpiresMs + SNAPSHOT_TTL_GRACE_SECONDS * 1000
    ttl = Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000))
  } else {
    // FAILED: no outputs, no expiry semantics — bounded failure-metadata retention.
    ttl = FAILED_SNAPSHOT_TTL_SECONDS
    expiresAtMs = nowMs + FAILED_SNAPSHOT_TTL_SECONDS * 1000
  }

  const snapshot: ManagedSnapshot = {
    v: SNAPSHOT_VERSION,
    jobId: input.jobId,
    account: input.identity.account,
    product: input.identity.product,
    status: input.status,
    manifest: input.manifest,
    destination: input.destination,
    managedExpiresAt,
    ...(input.runToken !== undefined ? { runToken: input.runToken } : {}),
    ...(input.error !== undefined ? { error: input.error } : {}),
  }
  // NX: keep the first writer's snapshot (and its managedExpiresAt + TTL) on any retry/duplicate.
  await redis().set(snapshotKey(input.identity, input.jobId), JSON.stringify(snapshot), 'EX', ttl, 'NX')
  return expiresAtMs
}

/**
 * Read the terminal snapshot for the caller's OWN (jobId) in their tenant namespace — the durable
 * polling authority. Returns null when there is no record (never written, or aged past its grace),
 * or when the stored value is unparseable / a foreign shape / a mismatched tenant (defense in depth
 * against a key collision — the key already scopes by tenant). Never throws on a bad value; a Redis
 * error propagates so the caller can decide (operations maps it to a retryable 5xx, not a wrong
 * terminal answer).
 */
export async function readManagedSnapshot(
  identity: CallerIdentity,
  jobId: string
): Promise<ManagedSnapshot | null> {
  const raw = await redis().get(snapshotKey(identity, jobId))
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    logEvent('managed_snapshot_unparseable', { jobId })
    return null
  }
  const snap = parsed as Partial<ManagedSnapshot>
  if (
    !snap ||
    snap.v !== SNAPSHOT_VERSION ||
    (snap.status !== 'SUCCEEDED' && snap.status !== 'FAILED') ||
    typeof snap.managedExpiresAt !== 'string' ||
    !snap.destination ||
    // Tenant guard: the key is tenant-scoped, so this only fails on corruption/collision.
    snap.account !== identity.account ||
    snap.product !== identity.product
  ) {
    return null
  }
  return snap as ManagedSnapshot
}
