/**
 * Optional Sentry error reporting for the media-encoding service.
 *
 * No-op unless SENTRY_DSN is set — dev, test, and any deploy without a DSN behave exactly
 * as before. Sentry is reported to IN ADDITION to the structured error logs (logging.ts),
 * not instead of them: the JSON log stream stays the source of truth, Sentry is the
 * alerting/aggregation layer so a terminal encode/callback failure surfaces as a named
 * alert instead of a line no one is tailing. (This gap is exactly why an IPv4-only bind
 * silently stranded every upload for so long — the service threw nothing it could see.)
 *
 * Capture is explicit at the known terminal error sites (server listen failure, unexpected
 * 5xx, terminal job failure, terminal callback-delivery failure, source-delete failure),
 * plus Sentry's default global handlers for uncaughtException / unhandledRejection.
 *
 * Privacy: we never enable sendDefaultPii, and we attach only identifiers/counts
 * (jobId, caller, contentType, mediaType) as tags — never media bytes, URLs with secrets, or
 * request bodies. Performance tracing is off by default (tracesSampleRate 0) to keep zero
 * overhead on the ffmpeg-bound worker.
 */

import * as Sentry from '@sentry/node'

import { config } from './config'
import { logger } from './logging'

let enabled = false

type Primitive = string | number | boolean | undefined

// Redact s3:// object paths and http(s) URLs that error messages embed — download() throws
// `... for s3://<bucket>/<key>` and callback failures carry the caller URL, and an object key
// can carry an upload/user identifier. We keep the error class/detail, drop the locator.
//
// Object keys are unconstrained (ObjectRefSchema.key = z.string().min(1)) and S3 permits
// spaces, so an s3:// locator can't be bounded by whitespace without leaking the key suffix.
// Our download() errors place the s3://<bucket>/<key> reference at the END of the message, so
// consume the s3 locator to end-of-line to guarantee the whole key is scrubbed. http(s) URLs
// contain no spaces, so those stay whitespace/quote-bounded (message detail after them survives).
const S3_LOCATOR_RE = /\bs3:\/\/[^\n]*/gi
const URL_LOCATOR_RE = /\bhttps?:\/\/[^\s'")]+/gi
function redact(text: string): string {
  return text
    .replace(S3_LOCATOR_RE, 's3://<redacted>')
    .replace(URL_LOCATOR_RE, 'https://<redacted>')
}

/** Strip request data and scrub locators from exception values/message before an event ships. */
function sanitizeEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  // Belt-and-suspenders even with RequestData disabled: never ship request body/headers.
  delete event.request
  for (const value of event.exception?.values ?? []) {
    if (value.value) value.value = redact(value.value)
  }
  if (typeof event.message === 'string') event.message = redact(event.message)
  return event
}

/** Initialize Sentry for a process group. Safe to call once at startup; no-op without a DSN. */
export function initSentry(processName: 'web' | 'worker'): void {
  const { dsn, environment, release } = config.sentry
  if (!dsn) {
    logger.info(
      { event: 'sentry_disabled', process: processName },
      'SENTRY_DSN unset — Sentry error reporting disabled (logs still emitted)'
    )
    return
  }
  Sentry.init({
    dsn,
    environment,
    release,
    sendDefaultPii: false,
    // No autoSessionTracking. The option existed on v8 and was set false here so a configured
    // SENTRY_RELEASE could never turn on session envelopes; v9 removed it, and release-health
    // sessions are now driven solely by httpIntegration being present. defaultIntegrations:false
    // below means it never is, so session envelopes stay off by construction rather than by flag.
    // Minimal error-only SDK. defaultIntegrations:false drops ALL of v8's auto machinery —
    // RequestData (would attach the /v1/encode body + bearer-token headers), Http/fetch (OTEL
    // HTTP instrumentation + breadcrumbs that wrap S3/callback traffic), release-health request
    // sessions (would emit session envelopes even without SENTRY_RELEASE errors), console and
    // local-variable capture — and we re-add only the error-capture integrations below.
    // skipOpenTelemetrySetup:true stops init from standing up an OTEL provider at all. Net:
    // no perf/OTel/HTTP wrapping on the ffmpeg worker, and no tracing even if an ambient
    // SENTRY_TRACES_SAMPLE_RATE is set — there is no perf integration left to honor it.
    skipOpenTelemetrySetup: true,
    defaultIntegrations: false,
    integrations: [
      Sentry.onUncaughtExceptionIntegration(),
      // mode:'strict' — report the rejection, then still terminate (Node's default). The
      // integration's default 'warn' logs and CONTINUES, which would leave a wedged process
      // running past a programmer error instead of letting Fly restart it.
      Sentry.onUnhandledRejectionIntegration({ mode: 'strict' }),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
      Sentry.contextLinesIntegration(),
    ],
    beforeSend: (event) => sanitizeEvent(event),
  })
  Sentry.setTag('process', processName)
  enabled = true
  logger.info({ event: 'sentry_enabled', process: processName, environment })
}

/**
 * Report an error to Sentry with identifier-only tags. No-op when Sentry is disabled, and
 * never throws — reporting must not mask or displace the original failure handling.
 */
export function captureException(
  err: unknown,
  ctx: { tags?: Record<string, Primitive>; extra?: Record<string, unknown> } = {}
): void {
  if (!enabled) return
  try {
    Sentry.captureException(err, { tags: ctx.tags, extra: ctx.extra })
  } catch (reportErr) {
    logger.error(
      { event: 'sentry_capture_failed', error: String(reportErr) },
      'failed to report an exception to Sentry'
    )
  }
}

/** Flush buffered events before the process exits. No-op when disabled; best-effort. */
export async function flushSentry(timeoutMs = 2000): Promise<void> {
  if (!enabled) return
  try {
    await Sentry.flush(timeoutMs)
  } catch {
    // best-effort on shutdown
  }
}

/** Test seam only. */
export function __isSentryEnabled(): boolean {
  return enabled
}
