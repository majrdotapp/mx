/**
 * Optional PostHog usage analytics for the media-encoding service.
 *
 * No-op unless POSTHOG_API_KEY is set — dev, test, and any deploy without the key behave
 * exactly as before. Same stance as sentry.ts, different question: Sentry aggregates FAILURES,
 * this aggregates USE — the glanceable cross-product adoption view (encodes by caller,
 * http-vs-mcp split, media types, encode durations) that the usage ledger answers
 * only via SQL. The ledger stays the billing truth; these events are IN ADDITION, and a
 * capture failure must never fail or slow an encode.
 *
 * Events go to a PostHog project for the service (kept separate from product
 * analytics). Privacy: properties are identifiers and counts only — caller,
 * contentType/mediaType, via, status, attempt/rendition counts, durations. Never object keys,
 * URLs, manifests, or media bytes (sentry.ts redacts locators for the same reason). distinctId
 * is the metering caller (a product identity), never a person.
 *
 * flushAt: 1 — both processes can stop at any moment (web scales to zero; the worker is
 * restarted by deploys), so each event posts immediately instead of waiting on a batch size
 * it might never reach. capture() enqueues to the SDK's background sender either way — nothing
 * here sits on the encode path.
 */

import { PostHog } from 'posthog-node'

import { config } from './config'
import { logger } from './logging'

type Primitive = string | number | boolean | null | undefined

let client: PostHog | null = null
let processTag: 'web' | 'worker' = 'web'

/** Initialize usage analytics for a process group. Safe to call once at startup; no-op without a key. */
export function initPosthog(processName: 'web' | 'worker'): void {
  processTag = processName
  const { apiKey, host } = config.posthog
  if (!apiKey) {
    logger.info(
      { event: 'analytics_disabled', process: processName },
      'POSTHOG_API_KEY unset — usage analytics disabled (logs still emitted)'
    )
    return
  }
  client = new PostHog(apiKey, { host, flushAt: 1 })
  logger.info({ event: 'analytics_enabled', process: processName })
}

/**
 * Record one usage event with identifier/count properties. No-op when disabled, and never
 * throws — analytics must not become a failure on paths that already delivered their result.
 * `service` and `process` ride every event so a shared project can slice without joins.
 */
export function captureUsage(
  event: string,
  distinctId: string,
  properties: Record<string, Primitive> = {}
): void {
  if (!client) return
  try {
    client.capture({
      distinctId,
      event,
      properties: { service: 'media-encoding', process: processTag, ...properties },
    })
  } catch (reportErr) {
    logger.error(
      { event: 'analytics_capture_failed', error: String(reportErr) },
      'failed to record a usage event to PostHog'
    )
  }
}

/** Flush and close before the process exits. No-op when disabled; best-effort. */
export async function shutdownPosthog(): Promise<void> {
  if (!client) return
  try {
    // Bounded: the SDK's default shutdown wait is 30s, far past Fly's kill_timeout — a hung
    // sink must not be what a deploy waits on.
    await client.shutdown(2000)
  } catch {
    // best-effort on shutdown
  }
  client = null
}

/**
 * Injective account/product analytics id — the same percent-encoded segment convention as
 * auth.internalJobId, because identity names are unconstrained and may themselves contain '/'
 * (raw concatenation would merge account `a` + product `b/c` with account `a/b` + product `c`).
 */
export function analyticsId(identity: { account: string; product: string }): string {
  return `${encodeURIComponent(identity.account)}/${encodeURIComponent(identity.product)}`
}

/** Test seam only. */
export function __isPosthogEnabled(): boolean {
  return client !== null
}
