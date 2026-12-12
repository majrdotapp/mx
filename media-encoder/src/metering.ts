/**
 * Usage metering: one event per terminal job outcome, POSTed to an external usage ledger.
 *
 * Best-effort BY DESIGN: metering never blocks, delays, or
 * fails an encode or a callback. postUsageEvent never throws — a failed write logs
 * `meter_write_failed` with the same counts, and that log line is the reconciliation backstop.
 *
 * Privacy invariant (same as the ledger's): counts and short enums only. Nothing from
 * source/destination (bucket names, keys), no callback URLs, no jobIds (caller-chosen — majr
 * uses upload ids), no filenames.
 */

import { config } from './config'
import type { Manifest } from './contract'
import type { CallerIdentity } from './identityCache'
import { logEvent } from './logging'

/** This service's canonical id — the ledger `service` discriminator every usage row carries AND
 *  the key-scope token the auth layer tests membership of (one vocabulary, deliberately: a key
 *  scoped to a name no service meters under would be a contradiction). Single-sourced here so
 *  metering and auth can never disagree about who we are. */
export const SERVICE_ID = 'media-encoding'

/** Byte/wall-clock measures captured at encode time and persisted on the job (alongside the
 *  manifest) so a job that completes via the delivery-retry fast path still meters the REAL
 *  encode cost, not the retry attempt's. All fields optional: a FAILED encode persists the
 *  partial costs it actually incurred (e.g. input bytes downloaded before ffmpeg rejected the
 *  media, elapsed worker time) and the event carries exactly what is known. */
export type JobMeasures = {
  inputBytes?: number
  outputBytes?: number
  encodeMs?: number
}

/** Fold one attempt's cost onto whatever prior attempts persisted. Every retry re-downloads
 *  the source and re-burns worker time, so byte/wall-clock COGS accumulate across attempts:
 *  the terminal event must report what the JOB cost, not what its last attempt cost (with the
 *  queue's attempts:3 default, last-attempt-only can under-report by two full downloads).
 *  A field unknown on both sides stays absent — the event never fabricates a zero. */
export function accumulateMeasures(
  prior: JobMeasures | undefined,
  attempt: JobMeasures
): JobMeasures {
  const sum = (a: number | undefined, b: number | undefined) =>
    a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0)
  return {
    inputBytes: sum(prior?.inputBytes, attempt.inputBytes),
    outputBytes: sum(prior?.outputBytes, attempt.outputBytes),
    encodeMs: sum(prior?.encodeMs, attempt.encodeMs),
  }
}

export type EncodeOutcome = 'SUCCEEDED' | 'FAILED'

/** media_type label: the manifest's type when the encode got that far, else the content-type
 *  family ("video/mp4" -> "video") so FAILED events still aggregate by media kind. */
function mediaTypeOf(contentType: string, manifest?: Manifest): string {
  return manifest?.type ?? contentType.split('/')[0] ?? 'unknown'
}

export function buildUsageEvent(args: {
  attribution: CallerIdentity
  contentType: string
  outcome: EncodeOutcome
  manifest?: Manifest
  measures?: JobMeasures
  /** Transport that initiated the work : 'http' or 'mcp'. A stamped metering
   *  label ONLY — never part of the reservation fingerprint, so http vs mcp is the same idempotent
   *  work. Defaults to 'http' for older jobs and the HTTP surface. */
  via?: 'http' | 'mcp'
}): {
  service: string
  account: string
  product: string
  via: 'http' | 'mcp'
  quantities: Record<string, number>
  labels: Record<string, string>
} {
  const { attribution, contentType, outcome, manifest, measures, via = 'http' } = args
  const quantities: Record<string, number> = { jobs: 1 }
  // Per-key: a FAILED encode carries only the costs it actually incurred (partial measures).
  if (measures?.inputBytes !== undefined) quantities.input_bytes = measures.inputBytes
  if (measures?.outputBytes !== undefined) quantities.output_bytes = measures.outputBytes
  if (measures?.encodeMs !== undefined) quantities.encode_ms = measures.encodeMs
  if (manifest && manifest.type !== 'image') {
    quantities.duration_seconds = manifest.primary.durationSec
  }
  if (manifest?.type === 'video') {
    quantities.renditions = manifest.renditions.length
  }
  return {
    service: SERVICE_ID,
    account: attribution.account,
    product: attribution.product,
    via,
    quantities,
    labels: { media_type: mediaTypeOf(contentType, manifest), status: outcome },
  }
}

/**
 * Fire one event at the ledger. Never throws; no retries (the ingest endpoint answers an
 * honest 503 when its store is down, and this log-line backstop carries the same counts).
 * Unconfigured (USAGE_INGEST_URL/KEY_MAP_TOKEN unset) => metering disabled, log-only.
 */
export async function postUsageEvent(
  event: ReturnType<typeof buildUsageEvent>,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  if (!config.usageIngestUrl || !config.keyMapToken) {
    // This line is the ONLY usage record in log-only mode — carry the full attribution pair
    // (product names are unique per account, so product alone cannot reconcile) and EVERY
    // label, spread rather than hand-picked so a new label can't silently miss the backstop
    // (media_type was dropped that way once — reconciliation couldn't split audio/video).
    logEvent('meter_disabled_event', {
      account: event.account,
      product: event.product,
      ...event.labels,
      ...event.quantities,
    })
    return
  }
  try {
    const res = await fetchImpl(config.usageIngestUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.keyMapToken}`,
      },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(config.meter.postTimeoutMs),
    })
    // Consume the body no matter the status: undici pins the socket to the response until
    // the body is read or canceled, so leaving the key-map service's tiny ack/problem bodies unread
    // would accumulate connections across a run of jobs and stall later best-effort posts.
    await res.arrayBuffer().catch(() => undefined)
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`)
    }
  } catch (err) {
    // Labels and quantities spread flat so the backstop line carries everything the lost
    // event held — during a key-map outage this is the only place the usage exists.
    logEvent('meter_write_failed', {
      account: event.account,
      product: event.product,
      error: err instanceof Error ? err.message : String(err),
      ...event.labels,
      ...event.quantities,
    })
  }
}
