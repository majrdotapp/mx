import type { APIGatewayEvent, S3Event, Context } from 'aws-lambda'
import jwt from 'jsonwebtoken'
import mime from 'mime-types'

import { logger } from 'src/lib/logger'
import {
  enqueueEncode,
  isAmbiguousEnqueueFailure,
} from 'src/lib/mediaEncoding'
import Sentry, { sentryWrapper } from 'src/lib/sentry'
import {
  failNeverEnqueuedUpload,
  markEnqueued,
  markProcessing,
} from 'src/services/uploads/uploads'

const checkAuth = async (event: APIGatewayEvent) => {
  const authorizationHeader = event.headers.authorization?.split(' ')
  const apiKey = authorizationHeader[1]

  // Use JWT to verify the apiKey
  jwt.verify(apiKey, process.env.API_KEY_SIGNING_SECRET, (err) => {
    if (err) {
      throw 'Invalid API key'
    }
  })
}

/**
 * The handler function is your code that processes http request events.
 * You can use return and throw to send a response or error, respectively.
 *
 * Important: When deployed, a custom serverless function is an open API endpoint and
 * is your responsibility to secure appropriately.
 *
 * @see {@link https://redwoodjs.com/docs/serverless-functions#security-considerations|Serverless Function Considerations}
 * in the RedwoodJS documentation for more information.
 *
 * @typedef { import('aws-lambda').APIGatewayEvent } APIGatewayEvent
 * @typedef { import('aws-lambda').Context } Context
 * @param { APIGatewayEvent } event - an object which contains information from the invoker.
 * @param { Context } context - contains information about the invocation,
 * function, and execution environment.
 */
// sentryWrapper (same as graphql.ts): without it an uncaught throw here would
// only reach Sentry if a manual captureException fired first.
export const handler = sentryWrapper(
  async (event: APIGatewayEvent, _context: Context) => {
    return filedrop(event)
  }
)

const filedrop = async (event: APIGatewayEvent) => {
  try {
    await checkAuth(event)
  } catch {
    return {
      statusCode: 401,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        error: 'Unauthorized: Invalid API key',
      }),
    }
  }

  try {
    const records = JSON.parse(event.body) as S3Event
    for (const record of records.Records) {
      const bucket = record.s3.bucket.name
      const key = decodeURIComponent(record.s3.object.key)
      // S3 events don't always carry contentType; fall back to the key's extension so the
      // encoder can still be selected.
      const contentType = record.s3.object.contentType || mime.lookup(key) || ''
      const uploadId = key.split('.')[0]

      // Route encoding to the media-encoder service (../media-encoder).
      {
        // The enqueue and the local PROCESSING write are two phases with different failure
        // semantics, so they get separate error boundaries:
        //
        //   1. enqueue — a failure is terminal ONLY when no service job can exist: a
        //      deterministic local/preflight config error (no request left the process) or a
        //      remote 4xx. An AMBIGUOUS failure (request sent, outcome unknown) stays
        //      non-terminal so the callback/sweeper can still reconcile it.
        //   2. markProcessing — best-effort bookkeeping AFTER the job is accepted. It must never
        //      fail the upload: the job is already with the service, and both the callback
        //      (encodingCallback) and the sweeper reconcile a still-PENDING row. Folding this
        //      into the enqueue try/catch is what let a transient DB error here be misclassified
        //      as deterministic and write FAILED — a terminal regression on an accepted job.
        let enqueueAccepted = true
        try {
          await enqueueEncode({ uploadId, key, bucket, contentType })
        } catch (err) {
          Sentry.captureException(err)
          if (!isAmbiguousEnqueueFailure(err)) {
            // Deterministic: a local/preflight failure (missing or malformed config — no request
            // was made) or a 4xx rejection. Fail fast instead of stranding a non-terminal upload
            // the sweeper's config-dependent poll couldn't recover either.
            //
            // Compare-and-set scoped to a NEVER-ENQUEUED PENDING upload (status PENDING AND
            // enqueuedAt IS NULL). A duplicate/retried filedrop can arrive after another invocation
            // already terminalized the upload (PROCESSED/FAILED), or after an accepted enqueue that
            // was left PENDING because its PROCESSING write threw (enqueuedAt set). This
            // deterministic failure must never overwrite any of those — only an upload that was
            // truly never handed to the service can fail here.
            await failNeverEnqueuedUpload(
              { id: uploadId },
              'failed to enqueue media encoding'
            )
            enqueueAccepted = false
          }
          // Ambiguous: leave the upload non-terminal and fall through to the best-effort
          // PROCESSING write; a later success callback (or the sweeper) reconciles it.
        }

        if (enqueueAccepted) {
          // Durably record the hand-off BEFORE the PROCESSING bookkeeping. If markProcessing then
          // throws and leaves the upload PENDING, enqueuedAt still proves a service job may exist,
          // so a later duplicate's deterministic failure (failNeverEnqueuedUpload) won't clobber it.
          try {
            await markEnqueued({ id: uploadId })
          } catch (enqueuedErr) {
            Sentry.captureException(enqueuedErr)
            logger.warn(
              { module: 'filedrop', uploadId },
              'media-encoding enqueue accepted but recording enqueuedAt failed'
            )
          }
          try {
            // Atomic PENDING→PROCESSING: PENDING-scoped so a fast terminal callback that already
            // landed isn't regressed.
            await markProcessing({ id: uploadId })
          } catch (bookkeepingErr) {
            // Post-acceptance bookkeeping failure: the job is already enqueued, so do NOT fail
            // the upload. Left PENDING — the callback and the sweeper both reconcile it.
            Sentry.captureException(bookkeepingErr)
            logger.warn(
              { module: 'filedrop', uploadId },
              'media-encoding enqueue accepted but markProcessing failed; ' +
                'upload left PENDING for callback/sweeper reconciliation'
            )
          }
        }
      }
    }
  } catch (error) {
    // This catch resolves with a 500, so sentryWrapper never sees a rejection —
    // capture explicitly, or a malformed event / DB failure here (e.g.
    // failNeverEnqueuedUpload during an outage) stays invisible to Sentry. And
    // log through pino, not console.log: console bypasses the PostHog Logs
    // sink and only ever reached `fly logs`.
    Sentry.captureException(error)
    logger.error({ module: 'filedrop', err: error }, 'filedrop failed')

    return {
      statusCode: 500,
    }
  }

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
    },
  }
}
