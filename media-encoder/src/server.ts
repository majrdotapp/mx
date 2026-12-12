/**
 * HTTP enqueue/status API (the SOA network surface). Stateless: validate → enqueue →
 * 202. The heavy work happens in the worker; completion arrives at the caller via a
 * signed callback (or is polled — polling-first). Auth is per-product API keys
 * (resolved via the key map); keys are the only credential.
 *
 * The routes are THIN ADAPTERS: each authenticates, parses, calls one transport-neutral
 * function in operations.ts, and maps the typed result/error to problem+json. The same functions
 * back the MCP tools, so the two surfaces can never drift.
 *
 * Entry point for the Fly `web` process group: `node dist/server.js`.
 *
 *   POST /v1/uploads       -> 201 managed upload contract   (503 when unconfigured)
 *   POST /v1/encode        -> 202 { jobId, status: "QUEUED" }
 *   GET  /v1/jobs/:jobId    -> { jobId, status, manifest?, error?, + managed outputs }
 *   GET  /healthz           -> { status: "ok" }   (unauthenticated)
 *   GET  /  /llms.txt  /openapi.json  -> discovery surface (unauthenticated, discovery.ts)
 */

import Fastify from 'fastify'
import type { FastifyReply, FastifyRequest } from 'fastify'

import { insufficientScopeParts, quotaParts } from './auth'
import { config } from './config'
import { EncodeRequestSchema, UploadRequestSchema } from './contract'
import { registerDiscoveryRoutes } from './discovery'
import { logger } from './logging'
import { registerMcpRoute } from './mcp'
import { startWakeReconciler } from './flyMachines'
import type { AuthedCaller, EnqueueResult } from './operations'
import { encodeQueueCounts } from './queue'
import {
  createManagedUpload,
  enqueueEncoding,
  getEncodingJob,
  identityCache,
  resolveRequestCaller,
} from './operations'
import { initSentry, captureException, flushSentry } from './sentry'
import { initPosthog, shutdownPosthog } from './posthog'

// No trustProxy. Fastify 4 accepted a hop count and this service passed 2, which resolved
// request.ip to the real client through Fly's appended X-Forwarded-For entry. Fastify 5 removed
// hop-count trust and FAILS CLOSED on a number: lib/request.js maps `typeof tp === 'number'` to a
// trust function that returns false for every address, because a hop count cannot validate the
// immediate peer and a direct caller can supply as many hops as it likes. Passing 2 here would
// therefore be silently equivalent to passing nothing, so the option is gone rather than inert.
//
// Nothing regressed: request.ip is not read anywhere in this service. It was always documented as
// a courtesy for logs and future plugins, never the address-keying mechanism. It now resolves to
// the socket peer — the Fly proxy on the public path, the sibling machine on 6PN.
//
// Do NOT reintroduce hop counting as a TrustProxyFunction. That reimplements exactly the spoofing
// vector Fastify 5 closed, and this service is reachable directly over 6PN (fly.toml), where a
// caller forges X-Forwarded-For freely. Address-keyed logic must use clientAddress() from
// ./clientAddress, whose components never depended on hop count.
export const app = Fastify({
  logger: false,
  bodyLimit: 1024 * 1024,
})

// Report unexpected server-side errors (thrown 5xx / unhandled) to Sentry in addition to
// logging. onError only observes — it never alters the response Fastify already produces —
// and expected 4xx (validation, auth, unsupported type) go out via problem() returns, not
// throws, so they don't reach here and don't create alert noise.
app.addHook('onError', async (request, _reply, error) => {
  const status = (error as { statusCode?: number }).statusCode
  if (status && status < 500) return
  captureException(error, {
    tags: { process: 'web', method: request.method, route: request.routeOptions?.url },
  })
})

function problem(
  reply: FastifyReply,
  status: number,
  title: string,
  detail?: string,
  code?: string
) {
  return reply
    .code(status)
    .type('application/problem+json')
    .send({ type: 'about:blank', title, status, ...(code ? { code } : {}), ...(detail ? { detail } : {}) })
}

/** Format a Zod parse failure into a problem+json detail string. */
function zodDetail(error: { issues: { path: (string | number)[]; message: string }[] }): string {
  return error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ')
}

// Retry-After mirrors the cache's actual retry policy: the 'retry' verdict only exists BEFORE the
// first successful key-map load (auth.ts ladder), where failures retry at the COLD cadence — so a
// shorter/longer deployment setting keeps the header honest.
const retryAfterSeconds = String(
  Math.max(1, Math.ceil(config.identity.coldRetryCooldownMs / 1000))
)

/** Resolve the caller via the shared ladder (operations.resolveRequestCaller), or send the
 *  problem+json the ladder dictates and return null. Identical verdicts to the MCP surface. */
async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<AuthedCaller | null> {
  const result = await resolveRequestCaller(request.headers.authorization)
  switch (result.kind) {
    case 'identified':
      return { identity: result.identity }
    case 'forbidden': {
      // Valid key, not scoped for this service (per-service key scopes). The body carries the
      // shared machine-remediation fields (code/required_scope/granted_scopes) + the RFC 6750
      // insufficient_scope header — an agent self-routes; it is never told to rotate or retry.
      const { body, headers } = insufficientScopeParts(result.identity)
      for (const [name, value] of Object.entries(headers)) reply.header(name, value)
      reply.code(403).type('application/problem+json').send(body)
      return null
    }
    case 'quota': {
      // The 429 rung (the platform's free-tier meter): one shared builder, byte-identical to /mcp;
      // Retry-After counts down to the reset. Never "rotate", never "retry shortly".
      const { body, headers } = quotaParts(result.block)
      for (const [name, value] of Object.entries(headers)) reply.header(name, value)
      reply.code(429).type('application/problem+json').send(body)
      return null
    }
    case 'unconfigured':
      problem(reply, 503, 'service auth not configured')
      return null
    case 'retry':
      // Presented key is unjudgeable (identity cache never loaded): retryable, never a 401
      // that would tell a correctly-configured consumer to rotate a key that is fine.
      reply.header('retry-after', retryAfterSeconds)
      problem(reply, 503, 'auth store unavailable, retry shortly')
      return null
    default:
      problem(reply, 401, 'unauthorized')
      return null
  }
}

/** Map an enqueue failure to its problem+json — one decision, so HTTP and MCP render the same
 *  verdict from the same tagged error. */
function enqueueProblem(reply: FastifyReply, result: Extract<EnqueueResult, { ok: false }>) {
  switch (result.error) {
    case 'caller_mismatch':
      return problem(reply, 400, 'caller mismatch', result.detail)
    case 'unsupported_type':
      return problem(reply, 400, 'unsupported content type', result.detail)
    case 'managed_storage_unavailable':
      // Well-formed request, but managed storage isn't ready (unset / not allowlisted / bad TTL).
      // Deliberate 503, matching /v1/uploads so the two surfaces agree on availability.
      return problem(reply, 503, 'managed storage unavailable', result.detail)
    case 'callback_delivery_unavailable':
      // A callback was supplied but no signing secret is configured — never enqueue a job that
      // could only fail delivery.
      return problem(reply, 503, 'callback delivery unavailable', result.detail)
    case 'callback_url_not_allowed':
      // The callback URL resolves to a non-public address (SSRF guard). A deliberate 400 with a
      // stable machine code — the caller must supply a publicly reachable callback endpoint.
      return problem(reply, 400, 'callback url not allowed', result.detail, 'callback_url_not_allowed')
    case 'ownership_denied':
      return problem(reply, 403, 'forbidden', result.detail)
    case 'bucket_not_allowed':
      return problem(reply, 403, 'bucket not allowed', result.detail)
    case 'bucket_grant_denied':
      // The bucket is service-allowlisted but this account/product has no grant for it (grants.ts).
      // A deliberate 403 with a stable machine code so clients never parse the title.
      return problem(reply, 403, 'bucket grant denied', result.detail, 'bucket_grant_denied')
    case 'managed_job_id_in_use':
      // A jobId reserved by a live result record — reusing it is a deliberate 409, not a silent second
      // run. Carries the stable machine code so clients never parse the title.
      return problem(reply, 409, 'managed job id in use', result.detail, 'managed_job_id_in_use')
    case 'source_not_found':
      // A hybrid scratch source that doesn't exist (e.g. the upload PUT never completed). A deliberate,
      // caller-actionable 404 with a stable machine code — never a retryable 503 for a permanently
      // absent object.
      return problem(reply, 404, 'source not found', result.detail, 'source_not_found')
  }
}

app.get('/healthz', async () => ({ status: 'ok' }))

// Unauthenticated discovery surface (service card, llms.txt, OpenAPI) — static self-description
// only; everything under /v1 stays bearer-authed.
registerDiscoveryRoutes(app)

// MCP surface : POST /mcp, stateless Streamable HTTP, same bearer auth. The tools
// call the same operations.ts functions the /v1 routes do — no duplicated business logic.
registerMcpRoute(app)

app.post('/v1/uploads', async (request, reply) => {
  const caller = await authenticate(request, reply)
  if (!caller) return reply

  // Body is optional; an empty body is accepted (=> {}).
  const parsed = UploadRequestSchema.safeParse(request.body ?? {})
  if (!parsed.success) {
    return problem(reply, 422, 'invalid request', zodDetail(parsed.error))
  }

  const result = await createManagedUpload(caller, parsed.data)
  if (!result.ok) {
    // Managed storage isn't fully ready (bucket unset, not allowlisted for source+destination,
    // invalid TTL config, or a presign failure). Deliberate 503 — the request is well-formed, the
    // capability is unavailable — never a leaked 500, and no upload URL was minted.
    return problem(
      reply,
      503,
      'managed storage unavailable',
      `managed uploads are not available (${result.reason})`
    )
  }
  return reply.code(201).send(result.contract)
})

app.post('/v1/encode', async (request, reply) => {
  const caller = await authenticate(request, reply)
  if (!caller) return reply

  const parsed = EncodeRequestSchema.safeParse(request.body)
  if (!parsed.success) {
    return problem(reply, 422, 'invalid request', zodDetail(parsed.error))
  }

  const result = await enqueueEncoding(caller, parsed.data)
  if (!result.ok) return enqueueProblem(reply, result)

  // 202 while QUEUED/PROCESSING (first enqueue and idempotent re-enqueues alike); 200 once the
  // job has already reached a terminal state, so a retry isn't told to keep waiting.
  const code = result.status === 'QUEUED' || result.status === 'PROCESSING' ? 202 : 200
  return reply.code(code).send({ jobId: result.jobId, status: result.status })
})

app.get('/v1/jobs/:jobId', async (request, reply) => {
  const caller = await authenticate(request, reply)
  if (!caller) return reply

  const { jobId } = request.params as { jobId: string }
  const result = await getEncodingJob(caller, jobId)
  if (!result.ok) {
    if (result.error === 'outputs_truncated') {
      // The encode SUCCEEDED but its managed output inventory is too large to list in one page —
      // fail loudly rather than serve a partial inventory the agent would silently re-host.
      return problem(
        reply,
        500,
        'managed output listing exceeded the page cap',
        'too many managed outputs to enumerate in a single page; contact support',
        'managed_outputs_truncated'
      )
    }
    if (result.error === 'outputs_expired') {
      // The managed objects have been lifecycle-deleted (retention window elapsed). 410 Gone is
      // deliberate — the resource existed and is permanently unavailable — never presigned URLs to
      // deleted objects.
      return problem(
        reply,
        410,
        'managed outputs expired',
        'the managed outputs for this job have been deleted (retention window elapsed)',
        'managed_outputs_expired'
      )
    }
    if (result.error === 'outputs_incomplete') {
      // A required artifact declared by the manifest is missing from the listing (an early lifecycle
      // deletion of one object). 410 Gone, no partial success and no URLs — the agent must not re-host
      // an asset whose playlist/segments/poster are absent.
      return problem(
        reply,
        410,
        'managed outputs incomplete',
        'a required output for this job is missing (partially deleted); the result is no longer retrievable',
        'managed_outputs_incomplete'
      )
    }
    // Lookup is scoped to the caller's own namespace, so a cross-product read misses and stays
    // 404 (not 403): a product must not learn whether another product's jobId exists.
    return problem(reply, 404, 'job not found')
  }
  return reply.send(result.body)
})

async function start(): Promise<void> {
  initSentry('web')
  initPosthog('web')
  if (identityCache === null) {
    logger.warn(
      { event: 'no_auth_configured' },
      'per-product key auth (KEY_MAP_URL + KEY_MAP_TOKEN) is not configured — ' +
        'all /v1 requests will be rejected (503)'
    )
  }
  // Warm the key map BEFORE binding the port so the first keyed requests are served from a
  // loaded map rather than the pre-load 503 window. ONE best-effort fetch (identityCache.warm). A
  // failure here is contained by the cache's cold cooldown — boot proceeds and the request path
  // keeps retrying until a fetch lands — so the hold is at most one KEY_MAP_FETCH_TIMEOUT_MS,
  // comfortably inside fly.toml's 10s health-check grace_period.
  await identityCache?.warm()

  // "If work is queued, a worker is running" — re-asserted on a timer from the always-on web
  // machine, so a wake lost to any race (cooldown suppression, a sleep that crossed an enqueue, a
  // worker that died during startup) repairs itself without the caller polling. Inert unless the
  // Machines API is configured.
  startWakeReconciler(async () => {
    const c = await encodeQueueCounts()
    return c.waiting + c.active + c.delayed + c.paused
  }, config.fly.reconcileMs)
  try {
    // Bind dual-stack (::), NOT 0.0.0.0. Consumers reach us over Fly's private network
    // (http://web.process.media-encoding.internal:8080), which is 6PN — and 6PN is
    // IPv6-only (fdaa:… addresses). A server bound to 0.0.0.0 listens on IPv4 only, so the
    // Fly proxy + health checks (local IPv4) still pass while every direct .internal enqueue
    // from another app arrives on IPv6 and is refused with ECONNREFUSED — silently stranding
    // uploads at the caller. '::' accepts IPv6 (6PN) and IPv4-mapped (proxy) alike.
    await app.listen({ host: '::', port: config.port })
    logger.info({ event: 'server_listening', port: config.port })
    // Deploys stop this process with a signal, not a listen error — flush the analytics queue
    // on the way out (flushAt:1 STARTS each send; it does not wait for it). Bounded; Fly's
    // kill_timeout force-kills regardless.
    for (const sig of ['SIGTERM', 'SIGINT'] as const) {
      process.once(sig, () => {
        // Stop accepting and drain in-flight requests FIRST (6PN callers hit this app directly,
        // so the flush window would otherwise accept enqueues that exit(0) then kills), THEN
        // flush analytics. Bounded; Fly's kill_timeout force-kills regardless.
        void app
          .close()
          .catch(() => {})
          .then(() => shutdownPosthog())
          .finally(() => process.exit(0))
      })
    }
  } catch (err) {
    logger.error({ event: 'server_error', err })
    captureException(err, { tags: { process: 'web', event: 'server_error' } })
    // Flush before exit — captureException is async-buffered and would otherwise be lost.
    await flushSentry()
    await shutdownPosthog()
    process.exit(1)
  }
}

if (require.main === module) {
  void start()
}
