import { Writable } from 'node:stream'

import { getOtlpLogger } from 'otlp-logger'
import pino from 'pino'

import { createLogger } from '@redwoodjs/api/logger'

import { currentEnvironment } from './env'

const isLocal = currentEnvironment === 'LOCAL'

// Deployed environments log at `info`; local development keeps `trace`.
//
// At `trace` a single GraphQL request emitted ~6 records in prod, four of them
// Redwood internals with empty attribute maps ("Processing GraphQL Parameters",
// "GraphiQL and Introspection Config", …). That volume buries the records that
// actually carry `operationName`/`requestId`, and errors/warnings — the ones
// worth reading — still pass at `info`. Override with LOG_LEVEL when a deployed
// environment genuinely needs to be turned up for a debugging session.
//
// LOG_LEVEL is validated rather than trusted: pino throws on an unknown level,
// which would take the process down at import time over a typo in a Fly secret.
// An unrecognized value falls back to the default for the environment.
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const

const isLogLevel = (value: string | undefined): value is pino.Level =>
  !!value && (LOG_LEVELS as readonly string[]).includes(value)

const level: pino.Level = isLogLevel(process.env.LOG_LEVEL)
  ? process.env.LOG_LEVEL
  : isLocal
  ? 'trace'
  : 'info'

// Locally, pretty-print to a human. Deployed, write raw JSON to stdout so Fly
// captures it: `fly logs` is a short-window backstop that stays readable even
// if OTLP shipping is misconfigured — which is exactly the failure this app has
// already hit once (its token sat unset for weeks).
const stdout = isLocal
  ? pino.transport({
      targets: [{ level, target: 'pino-pretty', options: { colorize: true } }],
    })
  : process.stdout

// Ship logs to PostHog Logs (OTLP), the queryable sink — it is reachable from
// the PostHog MCP (`query-logs`), which is what makes these logs usable for
// agent-assisted troubleshooting. Gated on POSTHOG_LOGS_TOKEN (the project's
// public `phc_…` write key): when it's unset, the sink is omitted and logs go
// to stdout only. The same module backs both api and worker, so each Fly app
// self-identifies via FLY_APP_NAME (rebranded majr-→mx- for the log label; see
// createPosthogLogsSink).
//
// Why an in-process sink instead of `pino-opentelemetry-transport`: that
// transport peers on pino 10 (Redwood pins pino 8) and proved unreliable in its
// worker thread here. Instead we run otlp-logger in-process and fan pino out to
// it with pino.multistream. Auth is the `Authorization: Bearer` header — the
// OTLP exporter drops the `?token=` query param that PostHog also accepts,
// which otherwise yields a silent 401.
const posthogLogsToken = process.env.POSTHOG_LOGS_TOKEN

// Set by the PostHog sink (when enabled) to its bounded flush. Exposed via
// flushLogs() so callers that are about to terminate the process can await
// delivery first — e.g. worker startup logs a failure and then throws, and the
// simple processor's per-record export wouldn't otherwise finish before exit.
let posthogFlush: (() => Promise<unknown>) | undefined

// pino numeric levels → OpenTelemetry severity (number + text).
const PINO_TO_OTEL_SEVERITY_NUMBER: Record<number, number> = {
  10: 1, // trace
  20: 5, // debug
  30: 9, // info
  40: 13, // warn
  50: 17, // error
  60: 21, // fatal
}
const PINO_TO_OTEL_SEVERITY_TEXT: Record<number, string> = {
  10: 'trace',
  20: 'debug',
  30: 'info',
  40: 'warn',
  50: 'error',
  60: 'fatal',
}

// Derive a useful OTLP log body. pino calls that pass only an object (e.g.
// `logger.error({ module, ...err })`) leave `msg` undefined; fall back to a
// `message` attribute, then a serialization of the remaining fields, so PostHog
// gets searchable text instead of an empty `""`.
const logBody = (msg: unknown, attributes: Record<string, unknown>): string => {
  if (typeof msg === 'string' && msg.length > 0) return msg
  if (typeof attributes.message === 'string') return attributes.message
  try {
    return JSON.stringify(attributes)
  } catch {
    return ''
  }
}

// Redwood's api-server logs every unmatched route at pino level 50 (error):
// `Function ".env" was not found.`. In production that is not majr failing — it
// is unauthenticated strangers probing for secrets (`.ssh`, `wp-config.php.bak`,
// `terraform.tfstate`, …), and a single scan burst produced ~100 such records in
// a few seconds. Left alone they dominate the error stream and make it useless
// for spotting real failures, including as an alerting baseline.
//
// Dropped from the PostHog sink only — stdout stays the unfiltered firehose, so
// `fly logs` still shows scan activity if anyone wants to look at it.
const SCANNER_NOT_FOUND = /^Function ".*" was not found\.$/

const isScannerNoise = (level: number, msg: unknown): boolean =>
  level === 50 && typeof msg === 'string' && SCANNER_NOT_FOUND.test(msg)

const createPosthogLogsSink = (token: string): Writable => {
  // The product is MX; the Fly apps are still named majr-* (renaming live
  // prod apps is a separate infra migration), so rebrand the log service label
  // here by mapping the app name's majr- prefix to mx-. api and worker stay
  // distinct — majr-api-prod → mx-api-prod, majr-worker-prod → mx-worker-prod
  // — and any non-majr app name (or the local fallback) passes through unchanged.
  const serviceName = (process.env.FLY_APP_NAME || 'majr-api').replace(
    /^majr-/,
    'mx-'
  )
  const otlp = getOtlpLogger({
    loggerName: serviceName,
    serviceVersion: process.env.FLY_IMAGE_REF || 'unknown',
    resourceAttributes: {
      'service.name': serviceName,
      'deployment.environment': currentEnvironment,
    },
    logRecordProcessorOptions: {
      // Export each record as it's logged rather than batching. A batch queue
      // is lost if the process exits before its timer fires — e.g. a worker
      // startup crash that logs the failure and then throws. Per-record export
      // means one HTTP request per log line, which is why the `info` default
      // and the scanner filter above matter: prod measured ~28 records/30min at
      // `info`. Revisit batching (plus an app-level flush hook) if sustained
      // volume climbs materially above that.
      recordProcessorType: 'simple',
      exporterOptions: {
        // PostHog's OTLP receiver speaks protobuf over HTTP.
        protocol: 'http/protobuf',
        protobufExporterOptions: {
          url:
            process.env.POSTHOG_LOGS_ENDPOINT ||
            'https://us.i.posthog.com/i/v1/logs',
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    },
  })

  // Flush in-flight exports before the process exits so a deploy/restart
  // doesn't drop logs still on the wire. Bounded (< Fly's 5s kill_timeout) so
  // it can't stall termination, and idempotent. We exit explicitly rather than
  // re-raise the signal: api (rw-server, exec'd in docker/api.sh) and worker
  // (node entrypoint) both run Node as PID 1, which has no default signal
  // action, and neither Redwood nor the worker registers another signal
  // handler.
  let flushing: Promise<unknown> | undefined
  const flush = () => {
    if (!flushing) {
      flushing = Promise.race([
        otlp.shutdown(),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ])
    }
    return flushing
  }
  posthogFlush = flush
  const onSignal = () => {
    void flush().finally(() => process.exit(0))
  }
  process.once('SIGTERM', onSignal)
  process.once('SIGINT', onSignal)

  return new Writable({
    write(chunk, _encoding, callback) {
      try {
        // Drop pino's level/time/pid/hostname from the OTLP attributes: level
        // maps to severity, time to the record timestamp, and pid/hostname are
        // already covered by the OTEL resource detectors.
        const {
          level,
          msg,
          time: _time,
          pid: _pid,
          hostname: _hostname,
          ...attributes
        } = JSON.parse(chunk.toString())
        if (isScannerNoise(level, msg)) {
          callback()
          return
        }
        otlp.emit({
          severityNumber: PINO_TO_OTEL_SEVERITY_NUMBER[level] ?? 9,
          severityText: PINO_TO_OTEL_SEVERITY_TEXT[level] ?? 'info',
          body: logBody(msg, attributes),
          attributes,
        })
      } catch {
        // Never let log shipping break the app; drop unparseable lines.
      }
      callback()
    },
    final(callback) {
      void flush().finally(() => callback())
    },
  })
}

// stdout always, PostHog when configured. Each multistream entry needs an
// explicit level: pino defaults unlevelled entries to `info`, which would drop
// debug/trace records locally before they reach either stream.
const destination = posthogLogsToken
  ? pino.multistream([
      { stream: stdout, level },
      { stream: createPosthogLogsSink(posthogLogsToken), level },
    ])
  : stdout

/**
 * Creates a logger with RedwoodLoggerOptions
 *
 * These extend and override default LoggerOptions,
 * can define a destination like a file or other supported pino log transport stream,
 * and sets whether or not to show the logger configuration settings (defaults to false)
 *
 * @param RedwoodLoggerOptions
 *
 * RedwoodLoggerOptions have
 * @param {options} LoggerOptions - defines how to log, such as redaction and format
 * @param {string | DestinationStream} destination - defines where to log, such as a transport stream or file
 * @param {boolean} showConfig - whether to display logger configuration on initialization
 */
// Credentials must never reach a log sink, and an AxiosError carries them by
// default. pino's standard `err` serializer copies every enumerable own
// property off the error, and axios hangs the whole request config on its
// errors — so one timed-out request logged as `{ err }` writes the outbound
// `Authorization` header verbatim to stdout AND ships it to PostHog Logs, where
// it is queryable and retained.
//
// Probed against this exact logger, a single failed POST put the bearer in
// THREE places: `err.config.headers.authorization`,
// `err.request._options.headers.authorization`, and — as a raw HTTP header blob
// that no field-level rule can reach — `err.request._currentRequest._header`.
// That last one is why the whole `err.request` subtree goes rather than a
// targeted path: it is a Node ClientRequest, useless in a log line, and it
// re-encodes every header as text.
//
// This is not specific to any one client. Every outbound caller here sends a
// bearer (media-encoding, Knock, Resend), so the redaction lives
// at the sink where it covers all of them and cannot be forgotten at a new call
// site. `type`, `message`, `stack` and `code` survive, which is what a reader
// actually needs.
const redact = {
  paths: [
    'err.config.headers.authorization',
    'err.response.config.headers.authorization',
    'err.request',
    '*.config.headers.authorization',
    'config.headers.authorization',
  ],
  censor: '[redacted]',
}

export const logger = createLogger({
  options: { level, redact },
  destination,
})

// Awaitable, bounded, terminal flush of the PostHog logs sink — it shuts the
// sink down, so call it only when the process is about to exit (e.g. before a
// fatal throw). No-op when PostHog logging is disabled.
export const flushLogs = (): Promise<unknown> =>
  posthogFlush ? posthogFlush() : Promise.resolve()
