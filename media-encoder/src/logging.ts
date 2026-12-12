/**
 * Structured JSON logging to stdout. Privacy invariant:
 * log *counts and identifiers*, never media bytes or full request bodies.
 */

import pino from 'pino'

import { config } from './config'

export const logger = pino({
  level: config.logLevel,
  base: { service: 'media-encoding' },
  // Pretty-print only when explicitly running locally with a TTY.
  transport:
    process.env.NODE_ENV !== 'production' && process.stdout.isTTY
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined,
})

/**
 * Emit a metered event line. Fields should be counts/ids (jobId, contentType,
 * encodeMs, outputBytes, source) — the future per-caller metering key is `source`.
 */
export function logEvent(
  event: string,
  fields: Record<string, string | number | boolean | undefined> = {}
): void {
  logger.info({ event, ...fields })
}
