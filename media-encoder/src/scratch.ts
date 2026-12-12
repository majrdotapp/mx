/**
 * The managed-scratch seam (managed storage). All logic for "let an agent hand us bytes over
 * temporary managed storage" lives behind this one module, so it can later be lifted into a
 * shared capability without re-plumbing the routes or the application layer — but in v1 it
 * stays inside media-encoding (no shared service, no platform abstraction). Four responsibilities:
 * mint an upload contract, assign the managed destination, validate managed-prefix ownership, and
 * turn a finished job's manifest + scratch objects into the structured, HLS-aware output result.
 *
 * Tenancy: every managed key is namespaced `…/{enc(account)}/{enc(product)}/…` using the SAME
 * encodeURIComponent composition as auth.internalJobId, so a prefix-ownership check matches the
 * stored key exactly and two products can never collide or read across one another. The trailing
 * slash on each namespace prefix is load-bearing: it stops `acme` from matching `acme2`.
 */

import { randomBytes } from 'node:crypto'

import { isDestinationBucketAllowed, isSourceBucketAllowed } from './buckets'
import { config } from './config'
import type {
  Destination,
  ManagedOutput,
  ManagedOutputResult,
  Manifest,
  ObjectRef,
  PrimaryPlayback,
  UploadContract,
} from './contract'
import { validateManagedArtifacts } from './artifacts'
import type { CallerIdentity } from './identityCache'
import { logEvent } from './logging'
import type { ScratchCapability } from './storage'
import {
  getManagedObjectText,
  headScratchSource,
  listManagedObjects,
  presignManagedGet,
  presignPut,
  probeScratchStorage,
} from './storage'

/** `uploads/{enc(account)}/{enc(product)}/` — the tenant's upload namespace. */
function uploadPrefix(identity: CallerIdentity): string {
  return `uploads/${encodeURIComponent(identity.account)}/${encodeURIComponent(identity.product)}/`
}

/** `outputs/{enc(account)}/{enc(product)}/` — the tenant's managed-output namespace. */
function outputPrefix(identity: CallerIdentity): string {
  return `outputs/${encodeURIComponent(identity.account)}/${encodeURIComponent(identity.product)}/`
}

function isoAfter(fromMs: number, ttlSeconds: number): string {
  return new Date(fromMs + ttlSeconds * 1000).toISOString()
}

/** True when a bucket is the configured scratch bucket (feature-off => always false). */
export function isScratchBucket(bucket: string): boolean {
  return Boolean(config.scratch.bucket) && bucket === config.scratch.bucket
}

export type ScratchReadiness = { ready: true } | { ready: false; reason: string }

/**
 * STATIC managed-scratch readiness: the cheap, no-I/O checks that must pass before
 * the managed journey can complete — otherwise `/v1/uploads` would mint a contract for a source
 * `/v1/encode` then rejects (`bucket_not_allowed`), or the presign would throw an uncaught 500.
 * First failure wins (every reason is a non-secret identifier safe to log):
 *   - SCRATCH_BUCKET configured;
 *   - the scratch bucket is permitted as a DESTINATION (the upload presign signs through the
 *     destination client, and managed outputs are written/listed there);
 *   - the scratch bucket is permitted as a SOURCE (the managed encode reads the upload back);
 *   - the TTL configuration is valid (presign + retention windows in range).
 * `ensureScratchReady()` runs these FIRST, then the active capability probe.
 */
export function assessScratchReadiness(): ScratchReadiness {
  if (!config.scratch.bucket) return { ready: false, reason: 'scratch_bucket_unset' }
  if (!isDestinationBucketAllowed(config.scratch.bucket)) {
    return { ready: false, reason: 'scratch_not_destination_allowed' }
  }
  if (!isSourceBucketAllowed(config.scratch.bucket)) {
    return { ready: false, reason: 'scratch_not_source_allowed' }
  }
  if (!config.scratch.ttlConfigValid) return { ready: false, reason: 'invalid_ttl_config' }
  return { ready: true }
}

// --- Active-probe readiness cache. Static readiness can pass while the
// runtime credential lacks a permission a flow uses; `ensureScratchReady(caps)` adds a real
// capability probe behind a small, single-flight cache. The cache is keyed BY CAPABILITY SET (Finding
// 5), so a GET-only hybrid isn't rejected for lacking DELETE — and a weaker cached set never
// satisfies a stronger request (a different key ⇒ a fresh probe). A monotonic generation
// stops a slow older probe from repopulating the cache after an invalidation. ---

type ReadinessCacheEntry = { at: number; state: ScratchReadiness }
const readinessCache = new Map<string, ReadinessCacheEntry>()
let readinessGeneration = 0
const readinessInFlight = new Map<string, { generation: number; promise: Promise<ScratchReadiness> }>()
// Success cached ~1 min (capability rarely changes); failure cached only briefly so a fixed
// credential recovers on the next request, without a probe storm against a struggling backend.
const READINESS_SUCCESS_TTL_MS = 60_000
const READINESS_FAILURE_TTL_MS = 5_000

function readinessTtl(state: ScratchReadiness): number {
  return state.ready ? READINESS_SUCCESS_TTL_MS : READINESS_FAILURE_TTL_MS
}

/** Canonical cache key for a capability set (order-independent). */
function capabilityKey(caps: readonly ScratchCapability[]): string {
  return [...new Set(caps)].sort().join(',')
}

/**
 * The ONE readiness gate shared by every scratch-touching flow, so they can never disagree. Static
 * checks first; then the active capability probe for exactly `caps` (cached per capability set +
 * coalesced, generation-guarded). Any failure — static, a missing permission, or an unexpected probe
 * error — returns `{ ready:false, reason }`, which every surface renders as a deliberate 503.
 */
export async function ensureScratchReady(
  caps: readonly ScratchCapability[]
): Promise<ScratchReadiness> {
  const staticReadiness = assessScratchReadiness()
  if (!staticReadiness.ready) return staticReadiness

  const key = capabilityKey(caps)
  const now = Date.now()
  const cached = readinessCache.get(key)
  if (cached && now - cached.at < readinessTtl(cached.state)) return cached.state
  // Coalesce: a probe already running for THIS capability set serves every concurrent caller.
  const inflight = readinessInFlight.get(key)
  if (inflight) return inflight.promise

  const generation = readinessGeneration
  const promise = (async () => {
    let state: ScratchReadiness
    try {
      const probe = await probeScratchStorage(config.scratch.bucket, caps)
      state = probe.ok ? { ready: true } : { ready: false, reason: `probe_${probe.reason}` }
    } catch (err) {
      // A probe that throws unexpectedly must still fail closed (503), never surface as a 500.
      logEvent('scratch_probe_error', { error: err instanceof Error ? err.message : String(err) })
      state = { ready: false, reason: 'probe_error' }
    }
    // Publish ONLY if no invalidation happened since this probe started.
    if (generation === readinessGeneration) readinessCache.set(key, { at: Date.now(), state })
    return state
  })()
  readinessInFlight.set(key, { generation, promise })
  void promise.finally(() => {
    const cur = readinessInFlight.get(key)
    if (cur && cur.promise === promise) readinessInFlight.delete(key)
  })
  return promise
}

/**
 * Drop ALL cached readiness AND defeat any older in-flight probe so the next `ensureScratchReady()`
 * runs (or awaits) a fresh one. Called when a REAL managed storage operation fails during later use
 * (a poll-time list/presign, or an upload presign): incrementing the generation guarantees a probe
 * that started before this point can't repopulate `ready:true` after the failure.
 */
export function invalidateScratchReadiness(): void {
  readinessGeneration++
  readinessCache.clear()
  // Detach any in-flight probes: they may still complete, but their now-stale generation blocks them
  // from repopulating the cache, and the next request starts a fresh probe under the new generation.
  readinessInFlight.clear()
}

/** The capabilities the managed upload journey (POST /v1/uploads → encode → poll) exercises. */
export const MANAGED_UPLOAD_CAPABILITIES: readonly ScratchCapability[] = ['PUT', 'GET', 'LIST', 'DELETE']

export type ScratchSourceReadiness =
  | { ready: true }
  | { ready: false; reason: string; sourceMissing?: boolean }

/**
 * Readiness for a scratch SOURCE feeding an EXTERNAL destination — the hybrid flow.
 * Unlike the managed-destination journey (a PUT/LIST/GET/DELETE sentinel
 * round-trip), this proves the GET capability by HEADing the ACTUAL owned source object: a HEAD on an
 * existing key needs no ListBucket (so it can't over-require LIST the way probing a nonexistent key
 * does) and simultaneously proves the object is present. A missing source is a deliberate,
 * caller-actionable outcome (`sourceMissing` → 404 "upload it first"), NOT a transient 503; a
 * denied/failed HEAD is a storage failure (503). When `retainSource:false`, DELETE capability is
 * additionally proven against an absent owned probe key (idempotent DeleteObject needs no ListBucket).
 * Static checks run first; the caller validates ownership before this. The source HEAD is uncached — a
 * per-request check of a specific object, cheap next to the encode it gates — while the DELETE
 * capability rides the shared per-capability-set cache.
 */
export async function ensureScratchSourceReadable(
  source: ObjectRef,
  opts: { retainSource: boolean }
): Promise<ScratchSourceReadiness> {
  const staticReadiness = assessScratchReadiness()
  if (!staticReadiness.ready) return staticReadiness
  const probe = await headScratchSource(source.bucket, source.key)
  if (probe === 'not_found') return { ready: false, reason: 'source_not_found', sourceMissing: true }
  if (probe === 'denied') return { ready: false, reason: 'probe_get_failed' }
  if (!opts.retainSource) {
    const del = await ensureScratchReady(['DELETE'])
    if (!del.ready) return del
  }
  return { ready: true }
}

/**
 * Mint a `POST /v1/uploads` contract: a presigned PUT into the caller's scratch upload namespace
 * plus the `source` to hand back to `POST /v1/encode`. The uploadId is high-entropy and the S3
 * object is the only state (no table, no Redis record).
 */
export async function createUploadContract(
  identity: CallerIdentity,
  input: { contentType?: string }
): Promise<UploadContract> {
  const uploadId = randomBytes(24).toString('base64url') // 192 bits, URL/key-safe
  const bucket = config.scratch.bucket
  const key = `${uploadPrefix(identity)}${uploadId}`
  const ttl = config.scratch.uploadPresignTtlSeconds
  const { url, headers } = await presignPut(bucket, key, {
    contentType: input.contentType,
    ttlSeconds: ttl,
  })
  return {
    uploadId,
    source: { bucket, key },
    upload: { url, method: 'PUT', headers, urlExpiresAt: isoAfter(Date.now(), ttl) },
    note: 'PUT your file bytes to upload.url, then pass source to POST /v1/encode.',
  }
}

/**
 * The default managed destination for an encode whose caller omitted `destination`: the scratch
 * bucket, keyed by the caller's output namespace + jobId. Returns the `managedDestination` stamp
 * the jobs path keys output-enrichment off.
 */
export function assignManagedDestination(
  identity: CallerIdentity,
  jobId: string
): { destination: Destination; managedDestination: true } {
  return {
    destination: { bucket: config.scratch.bucket, prefix: `${outputPrefix(identity)}${jobId}` },
    managedDestination: true,
  }
}

export type OwnershipVerdict =
  | { ok: true }
  | { ok: false; field: 'source' | 'destination'; detail: string }

/**
 * Enqueue-time ownership guard: a request may only name scratch keys inside ITS OWN tenant
 * namespace. Only scratch buckets are checked — a non-scratch source/destination stays governed
 * by the bucket allowlist, unchanged — so production callers (explicit non-scratch destination)
 * are never affected. High-entropy uploadIds + these prefix checks together block cross-tenant
 * reads and writes.
 */
export function validateManagedOwnership(
  identity: CallerIdentity,
  req: { source: ObjectRef; destination?: Destination }
): OwnershipVerdict {
  if (isScratchBucket(req.source.bucket)) {
    const want = uploadPrefix(identity)
    if (!req.source.key.startsWith(want)) {
      return { ok: false, field: 'source', detail: `managed source key must be under ${want}` }
    }
  }
  if (req.destination && isScratchBucket(req.destination.bucket)) {
    const want = outputPrefix(identity)
    if (!req.destination.prefix.startsWith(want)) {
      return {
        ok: false,
        field: 'destination',
        detail: `managed destination prefix must be under ${want}`,
      }
    }
  }
  return { ok: true }
}

/** manifest.type -> the primaryPlayback kind + which manifest field is the entry point. */
function primaryPlaybackFor(manifest: Manifest): PrimaryPlayback {
  switch (manifest.type) {
    case 'video':
      return { kind: 'hls', path: manifest.primary.path }
    case 'audio':
      return { kind: 'audio', path: manifest.primary.path }
    case 'image':
      return { kind: 'image', path: manifest.primary.path }
  }
}

/** The storage signer's safe-minimum remaining window. Below this we
 *  return `expired` rather than sign a URL that could cross the managed boundary — no forced 1s TTL. */
const SIGNER_MIN_TTL_SECONDS = 5

/** Signing slack subtracted from the remaining lifetime BEFORE computing the URL TTL.
 *  Each `presignManagedGet` runs AFTER the shared `signNow` and stamps its S3 signature
 *  from its own call time, so signing a batch at exactly the remaining lifetime would let the last
 *  URL outlive `managedExpiresAt`. Reserving this slack guarantees headroom: presigning is a LOCAL
 *  SigV4 computation (no network), so the whole ≤1000-object batch signs well within 5s, and one
 *  conservative batch budget is simpler — and never overshoots — versus re-timing each object. */
const SIGNER_SLACK_SECONDS = 5

/** Outcome of building a managed result: the structured result, or a deliberate refusal — a >1000
 *  object listing (`truncated`), a required artifact absent (`incomplete`), or too little lifetime
 *  left to sign safely (`expired`). */
export type ManagedOutputsOutcome =
  | { kind: 'ok'; result: ManagedOutputResult }
  | { kind: 'truncated' }
  | { kind: 'incomplete'; missing: string }
  | { kind: 'expired' }

/**
 * Turn a SUCCEEDED managed job into the structured result. Ordering is load-bearing:
 *  1. LIST the objects under the destination prefix (keys only — no presigning yet);
 *  2. VALIDATE that every artifact the persisted manifest requires (incl. every HLS segment each
 *     variant references) is present — if not, refuse with `incomplete` and mint NO URLs;
 *  3. RECOMPUTE the remaining lifetime with a FRESH `signNow`, AFTER all listing + validation work,
 *     so a slow validation can't leave us signing against a stale (too-large) window. A
 *     fixed signing slack is subtracted so the last signature in the batch (stamped a few ms after
 *     `signNow`) still expires before `managedExpiresAt`. If less than the signer's safe minimum
 *     remains after slack → `expired`; otherwise PRESIGN every object against that one `signNow` with
 *     `effectiveTtl = min(configured, remaining − slack)` — never a forced minimum that could cross
 *     `managedExpiresAt`, and `urlExpiresAt` = the actual signer expiry.
 *
 * `objectExpiresAt` is the ONE authoritative `managedExpiresAt` (identical for every output).
 */
export async function listAndPresignManagedOutputs(
  destination: Destination,
  manifest: Manifest,
  managedExpiresAt: string
): Promise<ManagedOutputsOutcome> {
  const { objects: listed, truncated } = await listManagedObjects(
    destination.bucket,
    destination.prefix
  )
  if (truncated) return { kind: 'truncated' }

  // Fail closed BEFORE presigning if a required artifact is missing. An empty inventory
  // fails here too (the manifest's primary can't be present), so this subsumes the old empty check.
  // A NoSuchKey on a required playlist read surfaces as `incomplete`; a real storage error re-throws.
  const inventory = new Set(listed.map((o) => o.key))
  const validation = await validateManagedArtifacts(manifest, inventory, (key) =>
    getManagedObjectText(destination.bucket, key)
  )
  if (!validation.ok) return { kind: 'incomplete', missing: validation.missing }

  // Remaining lifetime is computed HERE, after listing + validation, against one fresh
  // signing timestamp shared by every output, MINUS a fixed signing slack. The slack is the headroom
  // that absorbs the (few-ms, local) signing time of the whole batch so the last signature still
  // expires before managedExpiresAt. Below the signer's safe minimum after slack → refuse (no
  // overshoot, no forced minimum that could cross the boundary).
  const signNow = Date.now()
  const budgetSeconds = Math.floor((Date.parse(managedExpiresAt) - signNow) / 1000) - SIGNER_SLACK_SECONDS
  if (budgetSeconds < SIGNER_MIN_TTL_SECONDS) return { kind: 'expired' }

  const effectiveTtl = Math.min(config.scratch.outputPresignTtlSeconds, budgetSeconds)
  // Reported expiry = signNow + the actual signer TTL. effectiveTtl ≤ remaining − slack ⇒ the URL
  // expiry sits at least `slack` seconds before managedExpiresAt, so any real signing delay across the
  // batch (bounded well under the slack) can never push a signature past the object's lifecycle.
  const urlExpiresAt = new Date(signNow + effectiveTtl * 1000).toISOString()

  const outputs: ManagedOutput[] = await Promise.all(
    listed.map(async (o) => ({
      path: o.key,
      bytes: o.bytes,
      url: await presignManagedGet(destination.bucket, o.key, effectiveTtl),
      urlExpiresAt,
      objectExpiresAt: managedExpiresAt,
    }))
  )
  const poster =
    manifest.type === 'video' && manifest.poster ? { path: manifest.poster.path } : undefined
  const result: ManagedOutputResult = {
    manifest,
    primaryPlayback: primaryPlaybackFor(manifest),
    ...(poster ? { poster } : {}),
    outputs,
    storage: 'managed-temporary',
  }
  return { kind: 'ok', result }
}
