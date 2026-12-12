/**
 * Transport-neutral application layer (managed storage). The three operations the service
 * performs — mint a managed upload, enqueue an encode, read a job — live here as plain functions
 * over already-parsed input + a resolved caller. They never touch Fastify (or the MCP
 * SDK): each transport is a thin adapter that authenticates, calls one of these, and renders the
 * typed result/error in its own shape. This is what guarantees HTTP and MCP can't drift — they
 * are the SAME code path, not two copies.
 *
 * Auth resolution is also shared: `resolveRequestCaller` is the one ladder both transports call
 * before any operation, so a 401 / 503 + Retry-After verdict is identical on both surfaces.
 */

import { Job } from 'bullmq'

import { callerMismatch, canSeeJob, internalJobId, resolveCaller } from './auth'
import type { AuthResult } from './auth'
import { isDestinationBucketAllowed, isSourceBucketAllowed } from './buckets'
import { config } from './config'
import { authorizeBuckets } from './grants'
import type {
  EncodeRequest,
  JobStatus,
  ManagedOutputResult,
  Manifest,
  NormalizedEncodeRequest,
  UploadContract,
  UploadRequest,
} from './contract'
import { resolveCallbackTarget } from './egressGuard'
import { selectEncoder } from './encoders'
import { startWorkerMachines } from './flyMachines'
import type { CallerIdentity } from './identityCache'
import { IdentityCache } from './identityCache'
import { fetchIdentityMap } from './identityClient'
import { describeJob } from './jobStatus'
import { logEvent } from './logging'
import { analyticsId, captureUsage } from './posthog'
import type { EncodeJobData } from './queue'
import { enqueueEncode, encodeQueue } from './queue'
import {
  acquireReservation,
  readReservationToken,
  releaseReservation,
  reservationRunToken,
  reservationTtlSeconds,
} from './reservation'
import {
  assignManagedDestination,
  createUploadContract,
  ensureScratchReady,
  ensureScratchSourceReadable,
  invalidateScratchReadiness,
  isScratchBucket,
  listAndPresignManagedOutputs,
  MANAGED_UPLOAD_CAPABILITIES,
  validateManagedOwnership,
} from './scratch'
import { readManagedSnapshot } from './snapshot'

/** A caller resolved by the auth ladder: the identity their per-product key resolved to. */
export type AuthedCaller = { identity: CallerIdentity }

// --- Shared auth context (one instance, both transports) ---

// Per-product key auth, active only when the key map is configured (both vars set);
// otherwise null and the API rejects every request (keys are the only credential).
export const identityCache: IdentityCache | null =
  config.keyMapUrl && config.keyMapToken
    ? new IdentityCache({
        fetchMap: () => fetchIdentityMap(fetch),
        ttlMs: config.identity.cacheTtlMs,
        cooldownMs: config.identity.retryCooldownMs,
        coldCooldownMs: config.identity.coldRetryCooldownMs,
      })
    : null

/**
 * Resolve the caller from an Authorization header. Transport-neutral: returns the raw AuthResult
 * ladder verdict; each transport (HTTP problem+json, MCP error) renders its own shape. Both
 * surfaces MUST call this so their 401/503 semantics stay identical ("a 503 is never a verdict on
 * your key").
 */
export async function resolveRequestCaller(
  authorizationHeader: string | undefined
): Promise<AuthResult> {
  return resolveCaller(authorizationHeader, { cache: identityCache })
}

// --- Operation 1: create a managed upload ---

export type CreateUploadResult =
  | { ok: true; contract: UploadContract }
  | { ok: false; error: 'managed_storage_unavailable'; reason: string }

/**
 * Mint a presigned upload into the caller's managed-scratch namespace — but only when the WHOLE
 * managed journey is proven ready: static config/allowlist checks AND an active storage capability
 * probe. No contract is returned until readiness is proven, so a returned
 * `source` is guaranteed encodable AND the runtime credential is known to have PUT/LIST/GET/DELETE
 * on the scratch bucket. Any readiness failure, or a presign that still throws, maps to a single
 * deliberate 503 (`managed_storage_unavailable`) with a non-secret reason; no URL is minted and no
 * object is created in any failing path.
 */
export async function createManagedUpload(
  caller: AuthedCaller,
  input: UploadRequest
): Promise<CreateUploadResult> {
  // The upload journey exercises the full capability set (PUT the upload, then LIST/GET/DELETE later).
  const readiness = await ensureScratchReady(MANAGED_UPLOAD_CAPABILITIES)
  if (!readiness.ready) {
    logEvent('managed_storage_unavailable', {
      surface: 'uploads',
      reason: readiness.reason,
      account: caller.identity.account,
      product: caller.identity.product,
    })
    return { ok: false, error: 'managed_storage_unavailable', reason: readiness.reason }
  }
  try {
    const contract = await createUploadContract(caller.identity, input)
    logEvent('upload_presigned', {
      account: caller.identity.account,
      product: caller.identity.product,
      uploadId: contract.uploadId,
    })
    return { ok: true, contract }
  } catch (err) {
    // Readiness passed but the presign still failed (storage/presigner misconfig): map to the same
    // deliberate 503 rather than leak a 500, and mint nothing. A real storage op just failed after a
    // healthy probe, so invalidate the cached readiness — the next request re-probes rather than
    // trusting a now-stale `ready:true`.
    invalidateScratchReadiness()
    logEvent('managed_storage_unavailable', {
      surface: 'uploads',
      reason: 'presign_failed',
      account: caller.identity.account,
      product: caller.identity.product,
      error: err instanceof Error ? err.message : String(err),
    })
    return { ok: false, error: 'managed_storage_unavailable', reason: 'presign_failed' }
  }
}

// --- Operation 2: enqueue an encode ---

export type EnqueueError =
  | 'caller_mismatch'
  | 'unsupported_type'
  | 'managed_storage_unavailable'
  | 'callback_delivery_unavailable'
  | 'callback_url_not_allowed'
  | 'ownership_denied'
  | 'bucket_not_allowed'
  | 'bucket_grant_denied'
  | 'managed_job_id_in_use'
  | 'source_not_found'

export type EnqueueResult =
  | { ok: true; jobId: string; status: JobStatus }
  | { ok: false; error: EnqueueError; detail?: string }

/**
 * Release a reservation ONLY when we can prove no job for this run token was accepted.
 * Two identical first POSTs race: one gets `acquired`, the other `match` and may
 * add the job first under the SHARED reservation. If the acquirer's enqueue then throws — or times out
 * AFTER Redis already accepted the add — a blind compare-and-delete would strand that accepted job's
 * reservation, so its snapshot's run token would later mismatch a fresh reservation and polling would
 * 404 live outputs. So re-read the queued job: KEEP the reservation when a job with OUR run token
 * exists (accepted, by us or the duplicate); compare-and-delete only when NO job exists; never delete a
 * different-token job's reservation. Best-effort — a failed re-check must never mask the enqueue error,
 * and leaving the reservation in place is the safe direction (it self-heals at its TTL).
 */
async function releaseReservationIfUnaccepted(
  identity: CallerIdentity,
  jobId: string,
  internalId: string,
  runToken: string
): Promise<'released' | 'kept' | 'foreign' | 'unknown'> {
  try {
    const accepted = await Job.fromId(encodeQueue, internalId)
    if (!accepted) {
      await releaseReservation(identity, jobId, runToken)
      return 'released'
    }
    if ((accepted.data as EncodeJobData | undefined)?.runToken === runToken) {
      // A job for THIS run was accepted (possibly by a racing identical POST) — keep the reservation.
      logEvent('reservation_kept_accepted_job', { jobId })
      return 'kept'
    }
    // A different-token job holds the id — never delete another run's reservation.
    logEvent('reservation_release_skipped_foreign_job', { jobId })
    return 'foreign'
  } catch (err) {
    logEvent('reservation_release_check_failed', {
      jobId,
      error: err instanceof Error ? err.message : String(err),
    })
    return 'unknown'
  }
}

/**
 * Normalize + enqueue. Normalization (all at the edge, so the queue payload is concrete and the
 * worker never re-derives a default):
 *  - `caller` defaults to the credential's product (key-only onboarding); a key-authed caller may
 *    not claim another product.
 *  - `destination` defaults to the managed scratch prefix when omitted; a job whose destination
 *    resolves to scratch is stamped `managedDestination` so the jobs path enriches it.
 *  - managed-prefix ownership is enforced for any scratch source/destination (no-op otherwise, so
 *    production callers with an explicit non-scratch destination are byte-identical).
 */
export async function enqueueEncoding(
  caller: AuthedCaller,
  req: EncodeRequest,
  opts: { via?: 'http' | 'mcp' } = {}
): Promise<EnqueueResult> {
  const { identity } = caller

  // Attribution comes from the credential, not the body: a key-authed request may not claim
  // another product's name. Omitted => default to the credential's product.
  const resolvedCaller = req.caller ?? identity.product
  if (callerMismatch(resolvedCaller, identity)) {
    // `caller` is uncapped, so truncate the only log site reachable with a caller that FAILED the
    // credential match (every later site logs a caller that passed the gate).
    logEvent('encode_rejected', {
      reason: 'caller_mismatch',
      caller: resolvedCaller.slice(0, 200),
      product: identity.product,
    })
    return {
      ok: false,
      error: 'caller_mismatch',
      detail: 'caller does not match the product of the presented credential',
    }
  }

  // Callback delivery needs a signing secret. Reject a callback-bearing enqueue up front when the
  // secret is absent, rather than accept a job that could only ever fail delivery.
  if (req.callback && !config.callbackSecret) {
    logEvent('encode_rejected', { reason: 'callback_delivery_unavailable', jobId: req.jobId })
    return {
      ok: false,
      error: 'callback_delivery_unavailable',
      detail: 'callback delivery is not configured (no signing secret); omit callback to poll',
    }
  }

  // SSRF guard (defense in depth): the worker POSTs the completion callback to this caller-supplied
  // URL from inside the private network, so reject a URL that resolves to a non-public address here
  // rather than queue a job whose only effect would be an internal request on the caller's behalf.
  // Only a DEFINITIVE verdict (bad scheme/host, or resolves to a blocked address) rejects at
  // enqueue; a transient DNS blip is left for the worker, which re-guards and pins at delivery, so a
  // flaky resolver can't 400 a legitimate public callback. Rebinding is closed at delivery, not here.
  if (req.callback) {
    const target = await resolveCallbackTarget(
      req.callback.url,
      undefined,
      config.callback.allowPrivateNetwork
    )
    if (!target.ok && target.definitive) {
      logEvent('encode_rejected', { reason: 'callback_url_not_allowed', jobId: req.jobId })
      return {
        ok: false,
        error: 'callback_url_not_allowed',
        detail:
          'callback.url must resolve to a public address; private, loopback, link-local, and reserved hosts are refused',
      }
    }
  }

  if (!selectEncoder(req.contentType)) {
    logEvent('encode_rejected', { caller: resolvedCaller, contentType: req.contentType })
    return { ok: false, error: 'unsupported_type', detail: `no encoder for ${req.contentType}` }
  }

  // Resolve the destination first (an omitted destination defaults to managed scratch), so the
  // readiness gate, ownership, and the reservation check all see the concrete target.
  const destination = req.destination ?? assignManagedDestination(identity, req.jobId).destination
  const managedDestination = isScratchBucket(destination.bucket)

  // Readiness is required whenever EITHER side touches managed scratch, and only for the
  // capabilities that flow actually needs. A managed destination runs the full write+list+get+delete
  // journey (sentinel round-trip). A scratch SOURCE with an external destination needs only to READ the
  // source (+ DELETE for retainSource=false), so it proves GET by HEADing the ACTUAL source object —
  // never requiring ListBucket. A wholly non-scratch flow (production callers)
  // skips this entirely and is byte-identical.
  const usesScratch =
    req.destination === undefined ||
    isScratchBucket(req.source.bucket) ||
    isScratchBucket(destination.bucket)
  if (usesScratch) {
    if (managedDestination) {
      const readiness = await ensureScratchReady(MANAGED_UPLOAD_CAPABILITIES)
      if (!readiness.ready) {
        logEvent('managed_storage_unavailable', { surface: 'encode', reason: readiness.reason, jobId: req.jobId })
        return { ok: false, error: 'managed_storage_unavailable', detail: readiness.reason }
      }
    } else {
      // Hybrid: scratch SOURCE → external destination. Prove read capability + availability against the
      // real owned source object (no ListBucket), plus DELETE when retainSource=false. A genuinely
      // missing source is a deliberate 404 (upload the bytes first), not a retryable 503.
      const readiness = await ensureScratchSourceReadable(req.source, {
        retainSource: req.privacy?.retainSource !== false,
      })
      if (!readiness.ready) {
        logEvent('managed_storage_unavailable', { surface: 'encode', reason: readiness.reason, jobId: req.jobId })
        if (readiness.sourceMissing) {
          return {
            ok: false,
            error: 'source_not_found',
            detail: 'the managed source object does not exist (upload it before encoding)',
          }
        }
        return { ok: false, error: 'managed_storage_unavailable', detail: readiness.reason }
      }
    }
  }

  // App-layer allowlist (empty allowlist = unrestricted). storage.ts re-checks at execution as
  // defense in depth; this gives a fast 403 and keeps a disallowed target out of the queue.
  if (!isSourceBucketAllowed(req.source.bucket) || !isDestinationBucketAllowed(destination.bucket)) {
    logEvent('encode_rejected', {
      caller: resolvedCaller,
      reason: 'bucket_not_allowed',
      sourceBucket: req.source.bucket,
      sourceAllowed: isSourceBucketAllowed(req.source.bucket),
      destinationBucket: destination.bucket,
      destinationAllowed: isDestinationBucketAllowed(destination.bucket),
    })
    return {
      ok: false,
      error: 'bucket_not_allowed',
      detail: 'source or destination bucket is not in the service allowlist',
    }
  }

  // Per-identity grants: a NON-SCRATCH source/destination bucket must be one this account/product
  // is granted (grants.ts). Scratch sides are passed as null — they are tenant-scoped by prefix in
  // validateManagedOwnership below, not by grants. Enforcement is off (ok) when no grants are
  // configured (the global allowlist stays the only bound); when configured, a caller with no
  // matching grant is denied. Source and destination are validated independently.
  const grantVerdict = authorizeBuckets(
    identity,
    {
      source: isScratchBucket(req.source.bucket) ? null : req.source,
      destination: isScratchBucket(destination.bucket) ? null : destination,
    },
    config.bucketGrants
  )
  if (!grantVerdict.ok) {
    logEvent('encode_rejected', {
      reason: 'bucket_grant_denied',
      caller: resolvedCaller,
      field: grantVerdict.field,
    })
    return { ok: false, error: 'bucket_grant_denied', detail: grantVerdict.detail }
  }

  // Managed-prefix ownership: a request may only name scratch keys inside its own tenant
  // namespace. A no-op for non-scratch buckets, so it never touches production callers.
  const ownership = validateManagedOwnership(identity, { source: req.source, destination })
  if (!ownership.ok) {
    logEvent('encode_rejected', {
      reason: 'ownership_denied',
      caller: resolvedCaller,
      field: ownership.field,
    })
    return { ok: false, error: 'ownership_denied', detail: ownership.detail }
  }

  const normalized: NormalizedEncodeRequest = { ...req, caller: resolvedCaller, destination }
  const internalId = internalJobId(identity, req.jobId)

  // ATOMICALLY reserve the tenant/jobId before enqueue (one SET NX EX round trip) — not a
  // racy Job.fromId → snapshot lookup → add. The run token (a fingerprint of the normalized request)
  // lets a legitimate client retry (identical request) through as `match`, while a DIFFERENT request
  // reusing the same jobId is a `conflict` → 409. A managed reservation's TTL outlives the snapshot,
  // so while a managed result is live the jobId is unavailable for ALL new encodes under this tenant,
  // managed or not. The key is tenant-derived: another product's identical public jobId is
  // a different key (no conflict, no cross-tenant disclosure).
  const runToken = reservationRunToken(identity, normalized)
  const reservation = await acquireReservation(
    identity,
    req.jobId,
    runToken,
    reservationTtlSeconds(managedDestination)
  )
  if (reservation === 'conflict') {
    logEvent('encode_rejected', { reason: 'managed_job_id_in_use', jobId: req.jobId })
    return {
      ok: false,
      error: 'managed_job_id_in_use',
      detail: 'this jobId is reserved by a live result and cannot be reused until it expires',
    }
  }

  if (reservation === 'match') {
    // A legitimate retry of the SAME request. Report the existing state WITHOUT re-encoding — re-adding
    // after the BullMQ job was evicted would start a shadowed second run under the live reservation.
    const existing = await Job.fromId(encodeQueue, internalId)
    if (existing) {
      const status = describeJob(existing, await existing.getState()).status
      // A retry of a job that has not run yet is also proof that work is outstanding — and this
      // branch returns before the success-path wake. Without this, a caller whose first POST
      // errored after acceptance could retry forever against a sleeping worker.
      if (status === 'QUEUED' || status === 'PROCESSING') void startWorkerMachines()
      logEvent('encode_idempotent_retry', { jobId: req.jobId, status })
      return { ok: true, jobId: req.jobId, status }
    }
    const snap = await readManagedSnapshot(identity, req.jobId)
    if (snap) return { ok: true, jobId: req.jobId, status: snap.status }
    // Neither a job nor a snapshot survives (the run is gone) — nothing to shadow, so fall through and
    // re-enqueue safely under the still-live reservation.
  }

  // Enqueue. If a FRESH reservation was acquired and the add fails before work is accepted, release it
  // so the jobId isn't left reserved for a run that never started. BullMQ ignores a re-add
  // with an existing internal id, so reloading reports the job's REAL state, not always QUEUED.
  try {
    await enqueueEncode(normalized, identity, { managedDestination, runToken, via: opts.via })
  } catch (err) {
    // Release a FRESH reservation only after proving no job for this run token
    // was accepted — a racing identical POST that saw `match` may have already added the job under the
    // shared reservation, and a blind delete would strand it.
    if (reservation === 'acquired') {
      const release = await releaseReservationIfUnaccepted(identity, req.jobId, internalId, runToken)
      if (release === 'kept') {
        // The add threw AFTER Redis accepted this run's job (proven by the kept reservation).
        // The run is real, and no later identical retry passes the 'acquired' gate below (it
        // sees 'match' + the existing job) — so this catch is the one place it can be counted.
        //
        // It is also the one place the WAKE can happen for this job. The caller gets an error and
        // may never poll, and an identical retry returns early from the reservation-match branch
        // without reaching the success-path wake — so a callback-only caller would otherwise
        // leave a durable job on a sleeping worker. Acceptance is proven
        // here, which is the only condition a wake needs.
        void startWorkerMachines()
        captureUsage('encode_enqueued', analyticsId(identity), {
          account: identity.account,
          product: identity.product,
          contentType: req.contentType,
          via: opts.via ?? 'http',
          status: 'QUEUED',
        })
      }
    }
    throw err
  }
  // Wake the worker the instant the add resolves — BEFORE the status reads below, which can
  // themselves throw. The job is durable from the moment enqueueEncode returns,
  // so a Job.fromId/getState failure must not be able to skip the wake and leave a callback-only
  // caller's job on a sleeping worker.
  //
  // Deliberately NOT awaited: the 202 is truthful whether or not the wake lands, and blocking on
  // the Fly API here would put a third-party round trip on the caller's enqueue path — the exact
  // latency this service is careful about everywhere else. startWorkerMachines never rejects; the
  // void is the contract, not an oversight.
  void startWorkerMachines()

  const persisted = await Job.fromId(encodeQueue, internalId)
  const status = persisted ? describeJob(persisted, await persisted.getState()).status : 'QUEUED'

  logEvent('encode_enqueued', {
    jobId: req.jobId,
    caller: resolvedCaller,
    contentType: req.contentType,
    status,
  })
  // Same facts to PostHog (adoption view: encodes by caller, http-vs-mcp) — counts and
  // identifiers only, never object keys or URLs; the ledger stays the billing truth. Counted
  // for EVERY request that performed an accepting add: reaching here means 'acquired' (fresh
  // run) or the 'match' fall-through that re-enqueues after eviction — a real second worker
  // run that will emit a second outcome event, so suppressing it would leave outcomes >
  // enqueues under normal removeOnComplete eviction. Sequential idempotent retries still never reach this line (the existing-job/
  // snapshot branches return earlier); the one residual dup is two IDENTICAL POSTs in flight
  // in the same instant — BullMQ dedups the job, and one extra enqueued event was judged the
  // lesser error against systematically undercounting runs (no race-free creation proof
  // exists at this seam). distinct id is the credential-resolved account/product pair; via
  // defaults 'http' exactly like buildUsageEvent (the HTTP route omits opts.via).
  captureUsage('encode_enqueued', analyticsId(identity), {
    account: identity.account,
    product: identity.product,
    contentType: req.contentType,
    via: opts.via ?? 'http',
    status,
  })
  return { ok: true, jobId: req.jobId, status }
}

// --- Operation 3: read a job (+ managed-output enrichment) ---

/** The GET /v1/jobs/{id} body. Base fields are unchanged; the managed fields appear only
 *  for a SUCCEEDED managed job, so a non-managed job's response is byte-identical to older. */
export type JobResponse = {
  jobId: string
  status: JobStatus
  manifest?: unknown
  error?: string | null
  primaryPlayback?: ManagedOutputResult['primaryPlayback']
  poster?: ManagedOutputResult['poster']
  outputs?: ManagedOutputResult['outputs']
  storage?: ManagedOutputResult['storage']
}

export type GetJobResult =
  | { ok: true; body: JobResponse }
  | { ok: false; error: 'not_found' }
  | { ok: false; error: 'outputs_truncated' }
  | { ok: false; error: 'outputs_expired' }
  | { ok: false; error: 'outputs_incomplete' }

/**
 * Read a job in the caller's own namespace. Polling source-of-truth:
 *  - ACTIVE (non-terminal) job → BullMQ is the execution-state source.
 *  - MANAGED TERMINAL job → the durable Redis snapshot (snapshot.ts) is the authority, so a poll
 *    still succeeds even after BullMQ's operational cleanup has evicted the completed job. S3 is
 *    only the byte store; presigned URLs are minted here, at poll time, and ONLY while
 *    `now < managedExpiresAt`.
 *  - EXPIRED managed job → deliberate `410 outputs_expired`, never a 404 merely because BullMQ
 *    cleaned up, and never a presigned URL to a past-expiry object.
 *  - UNKNOWN/unauthorized → 404, tenant-isolated: the snapshot key (like the BullMQ id) is derived
 *    from the CALLER's identity, so a cross-tenant poll can't read — or reveal — another tenant's
 *    record; a cross-product BullMQ read misses via canSeeJob.
 */
export async function getEncodingJob(
  caller: AuthedCaller,
  jobId: string
): Promise<GetJobResult> {
  const job = await Job.fromId(encodeQueue, internalJobId(caller.identity, jobId))
  const data = job?.data as EncodeJobData | undefined
  const visible = Boolean(job && data && canSeeJob(data.attribution, caller.identity))

  // 1) Execution state for an ACTIVE (QUEUED/PROCESSING) job is always BullMQ's to report — the
  //    snapshot only exists once the job is terminal.
  let described: ReturnType<typeof describeJob> | undefined
  if (visible && job) {
    described = describeJob(job, await job.getState())
    if (described.status === 'QUEUED' || described.status === 'PROCESSING') {
      // PULL BACKSTOP for the scale-to-zero worker, mirroring the push/pull pair this service
      // already uses for callbacks. QUEUED means the job has not been picked up — which is normal
      // for a moment after enqueue, but is also exactly what a DROPPED WAKE looks like (Fly API
      // blip, or the enqueue landing while the token was unset). A caller that is polling
      // therefore repairs its own stuck job with no operator action. PROCESSING is deliberately
      // included: it costs nothing (every worker machine is already live, so the call is a listing
      // that starts nothing) and it covers a multi-machine group where one worker took the job and
      // a sibling is still asleep. Not awaited, same reasoning as the enqueue-path wake.
      void startWorkerMachines()
      return { ok: true, body: { jobId, ...described } }
    }
  }

  // 2) MANAGED TERMINAL authority: the durable snapshot, independent of BullMQ retention. The
  //    reservation now blocks any conflicting run from being enqueued, so a live snapshot is always
  //    the caller's own terminal result — serve it whenever present.
  const snapshot = await readManagedSnapshot(caller.identity, jobId)
  if (snapshot) {
    // Defense in depth: never serve a snapshot orphaned by a newer run. The reservation
    // outlives the snapshot, so if the live reservation's token differs, a different run holds the id
    // — treat the stale record as not-found. (A pre-round-5 snapshot has no token → served as before.)
    if (snapshot.runToken) {
      const reservationToken = await readReservationToken(caller.identity, jobId)
      if (reservationToken && reservationToken !== snapshot.runToken) {
        logEvent('managed_snapshot_token_mismatch', { jobId })
        return { ok: false, error: 'not_found' }
      }
    }
    // Branch on terminal STATUS before any output-expiry rule. A FAILED managed job has no
    // outputs to expire — report FAILED for the whole life of its snapshot, then 404, never oscillating
    // FAILED → 410 → FAILED.
    if (snapshot.status === 'FAILED') {
      return { ok: true, body: { jobId, status: 'FAILED', error: snapshot.error ?? 'encode failed' } }
    }
    // SUCCEEDED: refuse a clearly-expired job BEFORE listing; the fine-grained signing-time expiry
    // check (which accounts for time spent listing + validating) lives in the enrichment.
    if (Date.now() >= Date.parse(snapshot.managedExpiresAt)) {
      logEvent('managed_outputs_expired', { jobId, reason: 'past_managed_expiry' })
      return { ok: false, error: 'outputs_expired' }
    }
    return enrichManagedSuccess(jobId, snapshot.destination, snapshot.manifest, snapshot.managedExpiresAt)
  }

  // 3) No snapshot.
  if (visible && described) {
    // A managed SUCCEEDED job present in BullMQ but with no snapshot: the snapshot is written before
    // completion and outlives the objects, so within the BullMQ completed-retention window a managed
    // success ALWAYS has one. Its absence ⇒ the managed window elapsed (objects gone) ⇒ deliberate
    // 410, never a URL to a deleted object. (A managed FAILED job whose best-effort snapshot was lost
    // still reports FAILED via `described` below.)
    if (data?.managedDestination && described.status === 'SUCCEEDED') {
      logEvent('managed_outputs_expired', { jobId, reason: 'snapshot_absent' })
      return { ok: false, error: 'outputs_expired' }
    }
    // Non-managed terminal (production callers — byte-identical to older) OR managed FAILED.
    return { ok: true, body: { jobId, ...described } }
  }

  return { ok: false, error: 'not_found' }
}

/**
 * Build the structured managed result for a SUCCEEDED snapshot. `listAndPresignManagedOutputs`
 * lists → validates the required-artifact set → presigns (capping each URL to `maxUrlTtlSeconds`, the
 * caller's remaining lifetime), so this maps its tagged outcome: `truncated` → 500-shaped fail loud;
 * `incomplete` (a manifest artifact absent — likely early lifecycle deletion, NOT an IAM fault, so
 * readiness stays intact) → 410-shaped `outputs_incomplete`, no URLs minted. A real poll-time storage
 * failure invalidates the readiness cache and propagates (route onError → Sentry).
 */
async function enrichManagedSuccess(
  jobId: string,
  destination: EncodeJobData['destination'],
  manifest: Manifest | null,
  managedExpiresAt: string
): Promise<GetJobResult> {
  if (!manifest) {
    // A SUCCEEDED snapshot always carries a manifest; treat a missing one as not-found rather than
    // emit a malformed managed result.
    logEvent('managed_snapshot_missing_manifest', { jobId })
    return { ok: false, error: 'not_found' }
  }
  let outcome
  try {
    outcome = await listAndPresignManagedOutputs(destination, manifest, managedExpiresAt)
  } catch (err) {
    // A REAL storage failure (permission/network) — NOT a benign object-not-found, which the validator
    // already mapped to `incomplete`. Invalidate readiness and propagate (route onError → Sentry).
    invalidateScratchReadiness()
    throw err
  }
  if (outcome.kind === 'expired') {
    // Too little lifetime remained at signing time (validation consumed the window) — refuse rather
    // than sign a URL that could outlive the object.
    logEvent('managed_outputs_expired', { jobId, reason: 'below_signer_minimum' })
    return { ok: false, error: 'outputs_expired' }
  }
  if (outcome.kind === 'truncated') {
    // The managed inventory exceeded the single-page cap (≤1000 keys). A real encode never produces
    // this many, so rather than hand back a SILENTLY partial inventory — the agent would re-host an
    // incomplete asset and never know — fail deliberately and loudly.
    logEvent('managed_outputs_truncated', { jobId, prefix: destination.prefix })
    return { ok: false, error: 'outputs_truncated' }
  }
  if (outcome.kind === 'incomplete') {
    // A required artifact the persisted manifest declares (primary media, an HLS variant, a referenced
    // segment, or the poster) is absent from the listing — an early lifecycle deletion of one object
    // while siblings remain. Fail closed with NO URLs rather than return a manifest pointing at missing
    // files. Not an IAM fault, so readiness is left intact.
    logEvent('managed_outputs_incomplete', {
      jobId,
      prefix: destination.prefix,
      missing: outcome.missing,
    })
    return { ok: false, error: 'outputs_incomplete' }
  }
  const { result } = outcome
  return {
    ok: true,
    body: {
      jobId,
      status: 'SUCCEEDED',
      manifest,
      primaryPlayback: result.primaryPlayback,
      ...(result.poster ? { poster: result.poster } : {}),
      outputs: result.outputs,
      storage: result.storage,
    },
  }
}
