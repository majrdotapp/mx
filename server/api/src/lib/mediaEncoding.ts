/**
 * Thin client for the media-encoder service (../media-encoder).
 *
 * The sole encoding path (the in-process BullMQ encoder was removed after the cutover):
 * POST the source object + desired outputs to /v1/encode; the service encodes and
 * calls back to our encodingCallback function with the rendition manifest. We pass the
 * uploadId as the idempotency `jobId`, so no schema change is needed on this side.
 *
 * Two terminal paths reconcile a finished job onto our Upload row:
 *   - the push path: encodingCallback (webhook) when the service calls back, and
 *   - the pull path: the encodingSweeper job, which polls GET /v1/jobs/:jobId for
 *     uploads that have sat past the encode SLA (a missed/rejected callback).
 * Both funnel through reconcileUploadTerminalResult() so the manifest is applied exactly
 * one way.
 */

import { isAxiosError } from 'axios'

import { axios } from 'src/lib/axios'
import { db } from 'src/lib/db'
import type { PrismaTransactionClient } from 'src/lib/db'
import { logger } from 'src/lib/logger'
import { createImage } from 'src/services/images/images'
import {
  refreshUploadParent,
  transitionUploadStatus,
} from 'src/services/uploads/uploads'
import { createVideo } from 'src/services/videos/videos'

export type VideoManifest = {
  type: 'video'
  primary: { path: string; aspectRatio: number; durationSec: number }
  poster: { path: string; aspectRatio: number }
}
export type AudioManifest = {
  type: 'audio'
  primary: { path: string; durationSec: number }
  metadata?: Record<string, unknown> | null
}
export type ImageManifest = {
  type: 'image'
  primary: { path: string; aspectRatio: number }
}
export type Manifest = VideoManifest | AudioManifest | ImageManifest

/** Lifecycle states the service reports from GET /v1/jobs/:jobId. */
export type JobStatus = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED'

export type JobStatusResponse = {
  jobId: string
  caller?: string
  status: JobStatus
  error?: string | null
  manifest?: Manifest | null
}

/** The subset of a job result needed to drive an Upload to a terminal status. */
export type TerminalJobResult = {
  status: 'SUCCEEDED' | 'FAILED'
  error?: string | null
  manifest?: Manifest | null
}

export type UploadContext = { postId: string | null; trackId: string | null }

export type EnqueueEncodeArgs = {
  uploadId: string
  key: string
  bucket: string
  contentType: string
}

// Service-to-service base URL + bearer. Required by both the enqueue (push) and the
// status poll (pull) paths; validated up front so a half-configured deploy fails loudly
// instead of stranding uploads.
const requireServiceConfig = () => {
  const serviceUrl = process.env.MEDIA_ENCODING_SERVICE_URL
  const serviceToken = process.env.MEDIA_ENCODING_SERVICE_TOKEN

  const missing = [
    ['MEDIA_ENCODING_SERVICE_URL', serviceUrl],
    ['MEDIA_ENCODING_SERVICE_TOKEN', serviceToken],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name)

  if (missing.length) {
    throw new Error(
      `media-encoding service misconfigured; missing env: ${missing.join(', ')}`
    )
  }

  return { serviceUrl, serviceToken }
}

export const enqueueEncode = async ({
  uploadId,
  key,
  bucket,
  contentType,
}: EnqueueEncodeArgs) => {
  const { serviceUrl, serviceToken } = requireServiceConfig()
  const callbackUrl = process.env.MEDIA_ENCODING_CALLBACK_URL
  const callbackSecret = process.env.MEDIA_ENCODING_CALLBACK_SECRET

  // The enqueue path additionally needs the callback config: a missing secret would make
  // the webhook reject every completion, leaving uploads to sit in PENDING.
  const missing = [
    ['MEDIA_ENCODING_CALLBACK_URL', callbackUrl],
    ['MEDIA_ENCODING_CALLBACK_SECRET', callbackSecret],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name)

  if (missing.length) {
    throw new Error(
      `media-encoding service misconfigured; missing env: ${missing.join(', ')}`
    )
  }

  const body = {
    jobId: uploadId,
    caller: 'majr',
    contentType,
    // Source = the object filedrop saw land in the uploads bucket (<id>.<ext>).
    source: { bucket, key },
    // Destination = our public media bucket, one prefix per upload. The manifest paths
    // the service returns are exactly what we store and serve from MEDIA_BASE_URL.
    destination: {
      bucket: process.env.S3_MEDIA_BUCKET_PUBLIC,
      prefix: uploadId,
    },
    callback: { url: callbackUrl },
  }

  await axios.post(`${serviceUrl}/v1/encode`, body, {
    headers: { authorization: `Bearer ${serviceToken}` },
    timeout: 10_000,
  })

  logger.info(
    { module: 'mediaEncoding', uploadId, contentType },
    'enqueued media-encoding job'
  )
}

/**
 * Classify an enqueueEncode() failure: is the remote job's fate AMBIGUOUS (so the upload must
 * stay recoverable), or is the failure deterministic (so the caller fails it fast)?
 *
 * The invariant: an enqueue is ambiguous only when there is EVIDENCE that a remote request was
 * attempted and its acceptance is unknown. That evidence is read off the AxiosError structure
 * (the documented response / request / setup taxonomy), never message strings:
 *
 *  - `err.response` present → the request was sent and the server answered. Ambiguous only for the
 *    retryable statuses (5xx, plus 408/429 which retry-axios retries — the service may have
 *    accepted the job before erroring); any other 4xx is a deterministic rejection.
 *  - no response but `err.request` present → the request left the process but no answer came back
 *    (network error, timeout, socket hang up, connection refused). Ambiguous: the service may
 *    still hold the job, so a callback/sweep must be allowed to reconcile it.
 *  - neither response nor request → the AxiosError was thrown while SETTING UP the request, before
 *    it was dispatched (a malformed/unsupported URL, an adapter/config failure). No request left
 *    the process, so no service job can exist — deterministic, the same fail-fast bucket as a
 *    non-Axios preflight error (e.g. a missing MEDIA_ENCODING_* env, which throws a plain Error so
 *    `isAxiosError` is false).
 *
 * Being conservative about the no-response case (requiring `err.request`) is what stops a
 * bad-URL/config error from stranding an upload at PROCESSING forever: the sweeper's poll uses the
 * same client, so it would throw on every pass and never reconcile — a nonterminal upload that
 * only manual intervention could clear.
 */
export const isAmbiguousEnqueueFailure = (err: unknown): boolean => {
  if (!isAxiosError(err)) return false // local/preflight failure: no request was made

  // The server answered: ambiguous only for the retryable statuses; a definite 4xx is terminal.
  if (err.response) {
    const status = err.response.status
    return status >= 500 || status === 408 || status === 429
  }

  // No response. Ambiguous ONLY when axios records a dispatched request (`err.request`); an
  // AxiosError with neither response nor request was thrown during setup, before dispatch — no
  // remote job exists, so treat it as deterministic and fail fast.
  return err.request != null
}

/**
 * Poll the service for a single job's state (jobId == uploadId). Returns the job, or null
 * when the service has no record of it (404) — which the sweeper treats as a lost job.
 * Transient errors (timeouts, 5xx) are retried by the shared axios instance and otherwise
 * surface to the caller, which leaves the upload for the next sweep rather than failing it.
 */
export const getJobStatus = async (
  uploadId: string
): Promise<JobStatusResponse | null> => {
  const { serviceUrl, serviceToken } = requireServiceConfig()

  const res = await axios.get<JobStatusResponse>(
    `${serviceUrl}/v1/jobs/${uploadId}`,
    {
      headers: { authorization: `Bearer ${serviceToken}` },
      timeout: 10_000,
      // 404 is a normal "no such job" answer, not an error to retry/throw on.
      validateStatus: (status) => status === 200 || status === 404,
    }
  )

  if (res.status === 404) return null
  return res.data
}

/**
 * Idempotently materialize a manifest into the Video/Audio/Image row for an upload.
 *
 * Runs on the caller's transaction client so the media rows and the upload's terminal transition
 * commit (or roll back) together — see reconcileUploadTerminalResult. Retry-safe: if a previous
 * attempt already created the row, skip the (unique-uploadId) create so the upload can still reach
 * PROCESSED instead of looping on a duplicate-key error. Durations are Int columns — round
 * defensively in case the service ever reports fractional seconds.
 */
export const applyManifest = async (
  uploadId: string,
  upload: UploadContext,
  manifest: Manifest,
  tx: PrismaTransactionClient
): Promise<void> => {
  const uploadConnect = { connect: { id: uploadId } }
  const post = upload.postId ? { connect: { id: upload.postId } } : undefined
  const track = upload.trackId ? { connect: { id: upload.trackId } } : undefined

  switch (manifest.type) {
    case 'video':
      if (!(await tx.video.findFirst({ where: { uploadId } }))) {
        await createVideo(
          {
            path: manifest.primary.path,
            aspectRatio: manifest.primary.aspectRatio,
            duration: Math.round(manifest.primary.durationSec),
            poster: {
              path: manifest.poster.path,
              aspectRatio: manifest.poster.aspectRatio,
            },
            upload: uploadConnect,
            post,
          },
          tx
        )
      }
      break
    case 'image':
      if (!(await tx.image.findFirst({ where: { uploadId } }))) {
        await createImage(
          {
            path: manifest.primary.path,
            aspectRatio: manifest.primary.aspectRatio,
            upload: uploadConnect,
            post,
          },
          tx
        )
      }
      break
    case 'audio':
      if (!(await tx.audio.findFirst({ where: { uploadId } }))) {
        await tx.audio.create({
          data: {
            path: manifest.primary.path,
            duration: Math.round(manifest.primary.durationSec),
            metadata: (manifest.metadata ?? undefined) as never,
            upload: uploadConnect,
            track,
          },
        })
      }
      break
    default:
      throw new Error(`unknown manifest type: ${JSON.stringify(manifest)}`)
  }
}

/**
 * Drive an Upload to its terminal status from a finished job result. Shared by the webhook (push)
 * and sweeper (pull) so a job is reconciled exactly one way regardless of which path observes it
 * first — and enforces the terminal-state invariant at the DB write boundary via compare-and-set,
 * so it is safe even if both paths (or a duplicate callback) reconcile the same upload concurrently.
 *
 * Returns 'PROCESSED' | 'FAILED' when THIS call performed the transition, or 'NOOP' when the upload
 * was already terminal (another reconciler won) — an idempotent no-op that preserves the winner and
 * must not be reported as a state change.
 */
export const reconcileUploadTerminalResult = async ({
  uploadId,
  upload,
  result,
}: {
  uploadId: string
  upload: UploadContext
  result: TerminalJobResult
}): Promise<'PROCESSED' | 'FAILED' | 'NOOP'> => {
  // FAILED (or a success with no manifest): a plain terminal CAS, no media to materialize.
  if (result.status === 'FAILED' || !result.manifest) {
    const changed = await transitionUploadStatus({ id: uploadId }, 'FAILED', {
      error: result.error ?? 'encode failed',
    })
    // On a real transition transitionUploadStatus already fanned out. On a NOOP (already terminal),
    // re-run the idempotent parent refresh anyway so a retry heals a parent left stale by an earlier
    // winning reconcile whose post-commit refresh failed (see the SUCCEEDED path's fan-out note).
    if (!changed) await refreshUploadParent(uploadId)
    return changed ? 'FAILED' : 'NOOP'
  }

  // SUCCEEDED: apply the manifest and flip to PROCESSED in ONE transaction, gated on the terminal
  // CAS. The CAS runs first — if another reconciler already terminalized this upload (a sweeper
  // FAILED, or a duplicate success), it matches zero rows and we return WITHOUT writing any media,
  // so no Video/Image/Audio is orphaned onto a now-terminal upload. If the CAS wins but
  // applyManifest throws, the whole transaction rolls back (the upload reverts to its prior
  // nonterminal state, no half-applied media) and the callback/sweep retries. The invariant holds
  // both ways: PROCESSED always has its media, and media never exists without PROCESSED.
  const manifest = result.manifest
  const changed = await db.$transaction(async (tx) => {
    const { count } = await tx.upload.updateMany({
      where: { id: uploadId, status: { in: ['PENDING', 'PROCESSING'] } },
      data: { status: 'PROCESSED' },
    })
    if (count === 0) return false
    // Re-read the CURRENT parent INSIDE the winning transaction. The caller captured the upload's
    // post/track context earlier; createPost/createTrack may have attached this upload since, so the
    // passed `upload` can be stale and would materialize the media with post/track undefined —
    // orphaned while refreshUploadParent marks the parent READY. The row under the committed CAS is
    // authoritative, so the media attaches to the current parent atomically with the status flip.
    const current = await tx.upload.findUnique({
      where: { id: uploadId },
      select: { postId: true, trackId: true },
    })
    await applyManifest(uploadId, current ?? upload, manifest, tx)
    return true
  })

  // Fan out to the gating Post/Track after the transaction commits (so it reads committed rows).
  // Run on BOTH a win and a no-op: the refresh is idempotent, and on a no-op (already terminal) it
  // heals a parent left stale when a prior winning reconcile committed the terminal status but then
  // failed its post-commit refresh — the callback read-guard and the PENDING/PROCESSING-only sweeper
  // would otherwise never retry it.
  await refreshUploadParent(uploadId)
  return changed ? 'PROCESSED' : 'NOOP'
}
