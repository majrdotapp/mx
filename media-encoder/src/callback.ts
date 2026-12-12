/**
 * Signed completion callbacks. The worker POSTs the manifest (or a failure) to the
 * caller's callback URL, signed HMAC-SHA256 over the raw JSON body. The caller verifies
 * `X-Majr-Signature` with the shared secret and treats `jobId` as idempotency key.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'

import { config } from './config'
import type { CallbackPayload } from './contract'
import { pinnedLookup, resolveCallbackTarget } from './egressGuard'
import type { LookupAllFn, ResolvedAddress } from './egressGuard'
import { logEvent } from './logging'

export const SIGNATURE_HEADER = 'X-Majr-Signature'

/** Thrown when the caller permanently rejects a callback — the job must NOT retry. */
export class CallbackRejectedError extends Error {}

/**
 * Thrown when the caller-supplied callback URL is refused by the egress guard (it does not resolve
 * to a public address, or is malformed / a disallowed scheme). Delivery is abandoned WITHOUT retry
 * — a non-public target won't heal, and re-resolving each retry would only re-arm a DNS rebind.
 * The manifest is already persisted, so the job stays pollable.
 */
export class CallbackBlockedError extends Error {}

/**
 * HTTP statuses that mean "this payload is genuinely unacceptable, retrying won't help".
 * Narrowed to the codes that actually indicate a malformed/unprocessable body. Everything
 * else is retryable so transient cutover/deploy conditions self-heal — notably 401/403
 * (secret mismatch), 408/429/5xx, and 404/410 (a route temporarily missing during a caller
 * deploy is not proof the payload is bad).
 */
const PERMANENT_REJECTION_STATUSES = new Set([400, 422])

export function isPermanentRejection(status: number): boolean {
  return PERMANENT_REJECTION_STATUSES.has(status)
}

/** `sha256=<hex>` over the exact bytes that are sent as the body. */
export function signBody(rawBody: string, secret = config.callbackSecret): string {
  return 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex')
}

/** Constant-time signature check (exposed for the caller side / tests). */
export function verifySignature(
  rawBody: string,
  signature: string | undefined,
  secret = config.callbackSecret
): boolean {
  if (!secret || !signature) return false
  const expected = signBody(rawBody, secret)
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** The bounded result of one delivery attempt — only the status matters to the retry policy. */
export interface CallbackHttpResult {
  status: number
}

/** One POST attempt. The transport is a seam so tests exercise the retry/guard logic without
 *  sockets; the default (below) delivers over node:http(s) with the connection pinned to `addresses`. */
export type CallbackTransport = (args: {
  url: string
  host: string
  addresses: ResolvedAddress[]
  body: string
  signature: string
  timeoutMs: number
}) => Promise<CallbackHttpResult>

/**
 * Default transport: POST over `node:http(s).request`. Three SSRF/robustness properties come from
 * using the low-level request rather than fetch:
 *   * the `lookup` option pins the socket to the vetted address(es) — no connect-time re-resolution,
 *     so a DNS rebind between the guard and the dial cannot swap in an internal address;
 *   * `http(s).request` does NOT follow redirects, so a 30x is returned as-is (never walked to an
 *     unvetted host). The hostname stays in the URL, so TLS SNI + cert verification are unaffected;
 *   * an ABSOLUTE end-to-end deadline destroys the request after `timeoutMs` regardless of socket
 *     activity. `req.setTimeout` is only a socket-INACTIVITY timeout — inactive during DNS/TCP setup
 *     and never tripped by a response that trickles bytes forever — so an untrusted endpoint that
 *     blackholes the connect or drip-feeds the body could otherwise pin a worker slot open well past
 *     the configured timeout. The timer is cleared on the first settle (success, error, or itself).
 *
 * Exported for tests (real-socket deadline coverage); not part of any public contract.
 */
export const defaultTransport: CallbackTransport = ({ url, host, addresses, body, signature, timeoutMs }) =>
  new Promise<CallbackHttpResult>((resolve, reject) => {
    let settled = false
    let deadline: ReturnType<typeof setTimeout> | undefined
    const finish = (fn: () => void): void => {
      if (settled) return
      settled = true
      if (deadline) clearTimeout(deadline)
      fn()
    }
    const requestFn = new URL(url).protocol === 'https:' ? httpsRequest : httpRequest
    const req = requestFn(
      url,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [SIGNATURE_HEADER]: signature,
          'content-length': Buffer.byteLength(body).toString(),
        },
        lookup: pinnedLookup(host, addresses),
      },
      (res) => {
        const status = res.statusCode ?? 0
        res.resume() // drain the body and free the socket — only the status drives the retry policy
        res.on('end', () => finish(() => resolve({ status })))
        res.on('error', (err) => finish(() => reject(err)))
      }
    )
    req.on('error', (err) => finish(() => reject(err)))
    // Absolute deadline: tear the request down and settle, regardless of connect/read activity.
    deadline = setTimeout(() => {
      const err = new Error(`callback exceeded ${timeoutMs}ms deadline`)
      req.destroy(err) // also emits 'error' → finish() (a no-op once settled here)
      finish(() => reject(err))
    }, timeoutMs)
    req.write(body)
    req.end()
  })

export interface SendCallbackDeps {
  /** DNS resolver seam (tests). Defaults to the real system resolver. */
  lookupAll?: LookupAllFn
  /** HTTP transport seam (tests). Defaults to a pinned node:http(s) POST. */
  transport?: CallbackTransport
}

/**
 * Deliver a callback with bounded retries. Each attempt first resolves + vets the caller-supplied URL
 * through the SSRF egress guard, then pins the delivery to the vetted address. Verdicts:
 *   * DEFINITIVE unsafe (blocked/malformed/private target) → throw CallbackBlockedError immediately —
 *     permanent, no retry; the worker swallows it and completes the (pollable) job.
 *   * NON-DEFINITIVE (transient/indeterminate resolution — EAI_AGAIN, DNS timeout) → do NOT deliver
 *     this attempt; treat as a retryable failure so a resolver blip can heal via the retry loop (and,
 *     if it exhausts, BullMQ redelivery) rather than silently dropping a valid callback.
 * Then on the response: 2xx → done. A *permanent rejection* status (400/422) → CallbackRejectedError
 * (retrying a malformed payload won't help). Everything else (3xx/401/403/408/429/5xx/network) →
 * retry with exponential backoff up to CALLBACK_MAX_ATTEMPTS. Re-vetting per attempt keeps rebinding
 * closed: each attempt independently vets the address it then pins.
 */
export async function sendCallback(
  url: string,
  payload: CallbackPayload,
  deps: SendCallbackDeps = {}
): Promise<void> {
  const transport = deps.transport ?? defaultTransport
  const body = JSON.stringify(payload)
  const signature = signBody(body)
  const maxAttempts = config.callback.maxAttempts
  let lastError: unknown

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const target = await resolveCallbackTarget(
      url,
      deps.lookupAll,
      config.callback.allowPrivateNetwork
    )
    if (!target.ok) {
      if (target.definitive) {
        // Provably unsafe — permanent. No delivery, no retry.
        logEvent('callback_blocked', {
          jobId: payload.jobId,
          status: payload.status,
          reason: target.reason,
        })
        throw new CallbackBlockedError(`refusing to deliver callback: ${target.reason}`)
      }
      // Indeterminate resolution — fail closed for THIS attempt (never deliver), but retryable.
      logEvent('callback_resolve_deferred', {
        jobId: payload.jobId,
        status: payload.status,
        attempt,
        reason: target.reason,
      })
      lastError = new Error(`callback resolution failed: ${target.reason}`)
    } else {
      let res: CallbackHttpResult | undefined
      try {
        res = await transport({
          url,
          host: target.host,
          addresses: target.addresses,
          body,
          signature,
          timeoutMs: config.callback.timeoutMs,
        })
      } catch (err) {
        lastError = err // network error / timeout → retryable
      }

      if (res) {
        if (res.status >= 200 && res.status < 300) {
          logEvent('callback_delivered', {
            jobId: payload.jobId,
            status: payload.status,
            attempt,
            httpStatus: res.status,
          })
          return
        }
        if (isPermanentRejection(res.status)) {
          logEvent('callback_rejected', {
            jobId: payload.jobId,
            httpStatus: res.status,
          })
          throw new CallbackRejectedError(
            `callback rejected by caller: HTTP ${res.status}`
          )
        }
        // A 3xx is returned here rather than followed (node http(s) never follows) — a callback that
        // redirects is treated as an un-delivered, retryable response, never walked to a new host.
        lastError = new Error(`callback HTTP ${res.status}`)
      }
    }

    if (attempt < maxAttempts) {
      await sleep(Math.min(1000 * 2 ** (attempt - 1), 30_000))
    }
  }

  logEvent('callback_failed', {
    jobId: payload.jobId,
    status: payload.status,
    attempts: maxAttempts,
  })
  throw lastError instanceof Error
    ? lastError
    : new Error('callback delivery failed')
}
