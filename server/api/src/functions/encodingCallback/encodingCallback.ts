/**
 * Webhook that receives signed completion callbacks from the media-encoding SOA service.
 *
 * This is where the C1 coupling used to live (the in-process encoder wrote Prisma rows
 * directly). Now the service returns a manifest and this handler hands it to
 * reconcileUploadTerminalResult() — which creates the Video/Audio/Image row and calls
 * Upload.setStatus() (which already fans out to Post/Track.refreshStatus(), C2). The same
 * reconcile drives the encodingSweeper job (the pull-based backstop), so a missed callback
 * is recovered identically.
 *
 * Idempotent: keyed on the upload's status (acts only while PENDING/PROCESSING); a
 * duplicate or retried callback after a terminal status is a no-op. Signature is HMAC
 * over the raw body with MEDIA_ENCODING_CALLBACK_SECRET.
 */

import { createHmac, timingSafeEqual } from 'crypto'

import type { APIGatewayEvent, Context } from 'aws-lambda'

import { db } from 'src/lib/db'
import { logger } from 'src/lib/logger'
import type { Manifest } from 'src/lib/mediaEncoding'
import { reconcileUploadTerminalResult } from 'src/lib/mediaEncoding'
import { captureException, sentryWrapper } from 'src/lib/sentry'
import { refreshUploadParent } from 'src/services/uploads/uploads'

type CallbackPayload = {
  jobId: string
  caller: string
  status: 'SUCCEEDED' | 'FAILED'
  error: string | null
  manifest: Manifest | null
}

function verifySignature(rawBody: string, signature?: string): boolean {
  const secret = process.env.MEDIA_ENCODING_CALLBACK_SECRET
  if (!secret || !signature) return false
  const expected =
    'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex')
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

const json = (statusCode: number, body: Record<string, unknown> = {}) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

// sentryWrapper (same as graphql.ts): without it an uncaught throw here would
// only reach Sentry if a manual captureException fired first.
export const handler = sentryWrapper(
  async (event: APIGatewayEvent, _context: Context) => {
    return encodingCallback(event)
  }
)

const encodingCallback = async (event: APIGatewayEvent) => {
  const rawBody = event.body ?? ''
  const signature =
    event.headers['x-majr-signature'] ?? event.headers['X-Majr-Signature']

  if (!verifySignature(rawBody, signature)) {
    return json(401, { error: 'invalid signature' })
  }

  let payload: CallbackPayload
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return json(400, { error: 'invalid body' })
  }

  const uploadId = payload.jobId
  const upload = await db.upload.findUnique({
    where: { id: uploadId },
    select: { id: true, status: true, postId: true, trackId: true },
  })

  if (!upload) {
    logger.warn({ module: 'encodingCallback', uploadId }, 'upload not found')
    return json(200, { ignored: 'unknown upload' })
  }

  // Idempotency: only the first terminal callback reconciles. But re-run the idempotent parent
  // refresh: the winning reconcile commits the terminal status and THEN refreshes the gating
  // Post/Track out-of-transaction, so a crash/transient error between the two leaves the parent
  // stale. A retried callback is the only path that reaches an already-terminal upload again (the
  // sweeper scans only PENDING/PROCESSING), so healing here makes the parent refresh eventually
  // consistent.
  if (upload.status === 'PROCESSED' || upload.status === 'FAILED') {
    await refreshUploadParent(uploadId)
    return json(200, { ignored: 'already terminal' })
  }

  try {
    const status = await reconcileUploadTerminalResult({
      uploadId,
      upload,
      result: payload,
    })
    return json(200, { status })
  } catch (err) {
    // This catch resolves the handler with a 500 so the encoding service
    // retries, which means sentryWrapper never sees a rejection — capture
    // explicitly, or the principal failure path of the callback (a manifest
    // that won't apply) stays invisible to Sentry while retries burn out.
    captureException(err)
    logger.error(
      { module: 'encodingCallback', uploadId, err },
      'failed to apply encoding manifest'
    )
    // 5xx → the service retries the callback; the idempotency guard prevents dupes.
    return json(500, { error: 'failed to apply manifest' })
  }
}
