/**
 * MCP adapter — a THIN transport over the SAME transport-neutral operations the
 * HTTP routes use (operations.ts). No encoding / storage / polling / authorization / reservation /
 * tenancy logic lives here: `create_upload` → createManagedUpload, `encode_media` → enqueueEncoding,
 * `get_encoding_job` → getEncodingJob. So HTTP and MCP share auth, tenancy, scratch readiness,
 * ownership, reservation/idempotency, callback-secret rules, durable-snapshot + expiry behavior,
 * error CODES, and metering — the two surfaces cannot drift.
 *
 * Transport: Streamable HTTP, STATELESS (a fresh McpServer + transport per request — no session
 * affinity, no persistent SSE), JSON response mode, bearer API-key auth IDENTICAL to HTTP. Route:
 * POST /mcp (exact; GET is 405 — there is no server-initiated stream). Bytes never transit MCP:
 * `create_upload` returns a presigned PUT the client uploads to directly.
 */

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'

import { insufficientScopeParts, quotaParts } from './auth'
import { config } from './config'
import { EncodeRequestSchema, UploadRequestSchema } from './contract'
import { SERVICE_VERSION } from './discovery'
import { logEvent } from './logging'
import type { AuthedCaller, EnqueueResult, GetJobResult } from './operations'
import {
  createManagedUpload,
  enqueueEncoding,
  getEncodingJob,
  resolveRequestCaller,
} from './operations'
import { captureException } from './sentry'

const SERVER_INSTRUCTIONS =
  'Encode user media into streaming formats (video→HLS, audio→M4A, image→WebP) with managed ' +
  'temporary storage — no bucket required. Journey: create_upload → PUT the bytes to the returned ' +
  'URL (bytes never pass through MCP) → encode_media (omit destination for managed storage, omit ' +
  'callback to poll) → poll get_encoding_job with backoff → download the COMPLETE output package ' +
  'before objectExpiresAt. For HLS, download the whole prefix and preserve relative paths; the ' +
  'presigned master URL is NOT a permanent streaming endpoint.'

// Mirrors the HTTP surface's Retry-After (auth-store-unavailable): the 'retry' verdict only exists
// pre-first-load, where the cache retries at the COLD cadence — same value on both transports, so
// a 503 is never a verdict on the key on either.
const retryAfterSeconds = String(
  Math.max(1, Math.ceil(config.identity.coldRetryCooldownMs / 1000))
)

/** A JSON-shaped transport-level error. Auth runs BEFORE the JSON-RPC dispatch, so these mirror the
 *  HTTP surface's status codes exactly (401 / 503 + Retry-After). */
function transportError(reply: FastifyReply, status: number, message: string) {
  return reply
    .code(status)
    .type('application/json')
    .send({ jsonrpc: '2.0', error: { code: -32000, message }, id: null })
}

/** The SAME caller-resolution ladder the HTTP surface uses (operations.resolveRequestCaller). Any
 *  non-identified verdict sends the identical status HTTP's `authenticate()` would and returns null:
 *  missing/invalid → 401, cache-unloaded → 503 + Retry-After (never "rotate your key"),
 *  unconfigured → 503. */
async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<AuthedCaller | null> {
  const result = await resolveRequestCaller(request.headers.authorization)
  switch (result.kind) {
    case 'identified':
      return { identity: result.identity }
    case 'forbidden': {
      // Valid key, not scoped for this service: HTTP-level 403 on the transport POST, before
      // any JSON-RPC — tools never carry auth errors, and an agent is never shown capabilities
      // it cannot call. Body is the shared problem+json 403 (NOT the JSON-RPC envelope the
      // 401/503 neighbors use): the machine fields (code/required_scope/granted_scopes) are the
      // contract every surface serves byte-identically, and MCP clients surface the HTTP status
      // either way.
      const { body, headers } = insufficientScopeParts(result.identity)
      for (const [name, value] of Object.entries(headers)) reply.header(name, value)
      reply.code(403).type('application/problem+json').send(body)
      return null
    }
    case 'quota': {
      // The 429 rung (the platform's free-tier meter): HTTP-level on the transport POST, before
      // any JSON-RPC, from the ONE shared builder — byte-identical to the HTTP surface.
      const { body, headers } = quotaParts(result.block)
      for (const [name, value] of Object.entries(headers)) reply.header(name, value)
      reply.code(429).type('application/problem+json').send(body)
      return null
    }
    case 'unconfigured':
      transportError(reply, 503, 'service auth not configured')
      return null
    case 'retry':
      reply.header('retry-after', retryAfterSeconds)
      transportError(reply, 503, 'auth store unavailable, retry shortly')
      return null
    default:
      transportError(reply, 401, 'unauthorized')
      return null
  }
}

/** The shape both tool helpers return (a CallToolResult subset the SDK accepts). */
type ToolResult = {
  content: { type: 'text'; text: string }[]
  structuredContent?: Record<string, unknown>
  isError?: boolean
}

/** A successful tool result: the JSON payload in both the spec-required text block and
 *  structuredContent, so clients can parse either. */
function ok(data: Record<string, unknown>): ToolResult {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data) }],
    structuredContent: data,
  }
}

/** A tool error carrying the SAME stable machine code the HTTP surface returns in problem+json —
 *  one taxonomy across both transports, never a second one. */
function toolError(code: string, message: string): ToolResult {
  const payload = { code, message }
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  }
}

function zodDetail(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ')
}

/** Map an enqueue failure to a tool error. `result.error` IS the stable code (the same union HTTP's
 *  `enqueueProblem` switches on), so the code crosses transports unchanged. */
function enqueueToolError(result: Extract<EnqueueResult, { ok: false }>) {
  return toolError(result.error, result.detail ?? result.error)
}

/** Map a job-read failure to a tool error carrying the SAME code the HTTP surface uses. */
function getJobToolError(result: Extract<GetJobResult, { ok: false }>) {
  switch (result.error) {
    case 'outputs_truncated':
      return toolError(
        'managed_outputs_truncated',
        'too many managed outputs to enumerate in a single page; contact support'
      )
    case 'outputs_expired':
      return toolError(
        'managed_outputs_expired',
        'the managed outputs for this job have been deleted (retention window elapsed)'
      )
    case 'outputs_incomplete':
      return toolError(
        'managed_outputs_incomplete',
        'a required output for this job is missing (partially deleted); the result is no longer retrievable'
      )
    default:
      // Scoped to the caller's own namespace: a cross-tenant read misses and stays not_found, never
      // revealing whether another tenant's jobId exists.
      return toolError('not_found', 'job not found')
  }
}

/** Run a tool handler, letting KNOWN application results (the typed ok/error the mappers return) pass
 *  through, but catching UNEXPECTED exceptions — a dependency/programming failure (Redis down, an S3
 *  error). Without this the SDK serializes the raw rejection as a tool error: it would leak internal
 *  exception text (a Redis URL, S3 detail, a credential) to the client AND bypass Sentry, because a
 *  serialized tool result resolves handleRequest normally and Fastify's onError never fires. Capture
 *  exactly ONCE here (that same reason is why there's no double-capture) and return a sanitized,
 *  generic failure — never `err.message`. */
async function runTool(
  caller: AuthedCaller,
  tool: string,
  fn: () => Promise<ToolResult>
): Promise<ToolResult> {
  try {
    return await fn()
  } catch (err) {
    captureException(err, {
      tags: { process: 'web', surface: 'mcp', tool },
      extra: { account: caller.identity.account, product: caller.identity.product },
    })
    // Breadcrumb only — no raw message (Sentry holds the full exception); keeps secrets out of logs.
    logEvent('mcp_tool_failed', {
      tool,
      account: caller.identity.account,
      product: caller.identity.product,
    })
    return toolError('internal_error', 'The service could not complete the request. Retry later.')
  }
}

/** Build a per-request MCP server with the three tools bound to the authenticated caller. Stateless:
 *  one is created per request and discarded, so a caller closure can never bleed across requests. */
export function buildMcpServer(caller: AuthedCaller): McpServer {
  const server = new McpServer(
    { name: 'media-encoding', version: SERVICE_VERSION },
    { instructions: SERVER_INSTRUCTIONS }
  )

  // registerTool's generic instantiates too deep over zod 3.25 shapes (TS2589). `reg` erases the
  // generic to a stable signature; the runtime still receives the real shape (the SDK validates +
  // advertises it) and the handler. Handlers re-parse args with the contract schema, so the loose
  // arg type here costs no safety.
  const reg = server.registerTool.bind(server) as unknown as (
    name: string,
    // inputSchema is a ZodRawShape for the required-arg tools, or a full schema (create_upload uses
    // UploadRequestSchema.default({}) so omitted `arguments` validate to {}); the SDK accepts both.
    config: { description: string; inputSchema: unknown },
    handler: (args: Record<string, unknown>) => Promise<ToolResult>
  ) => void

  reg(
    'create_upload',
    {
      description:
        'Create a temporary managed upload destination. Returns a presigned PUT URL — you MUST PUT ' +
        'the file bytes directly to that URL with the returned method + headers; the bytes never ' +
        'pass through MCP. Then call encode_media with the returned `source`.',
      // create_upload's whole body is optional, and `tools/call.params.arguments` is optional too —
      // so a fresh agent's first call carries NO arguments. The SDK validates the registered schema
      // BEFORE the handler; a plain object shape rejects `undefined`. Registering the STRICT contract
      // wrapped in `.default({})` makes the SDK parse omitted/`{}`/`{contentType}` all to a valid
      // object, while still rejecting unknown keys and a malformed contentType (verified in tests).
      inputSchema: UploadRequestSchema.default({}),
    },
    async (args) =>
      runTool(caller, 'create_upload', async () => {
        const parsed = UploadRequestSchema.safeParse(args ?? {})
        if (!parsed.success) return toolError('invalid_request', zodDetail(parsed.error))
        const result = await createManagedUpload(caller, parsed.data)
        if (!result.ok) {
          return toolError('managed_storage_unavailable', `managed uploads are not available (${result.reason})`)
        }
        const c = result.contract
        return ok({
          uploadId: c.uploadId,
          source: c.source,
          upload: {
            url: c.upload.url,
            method: c.upload.method,
            headers: c.upload.headers,
            urlExpiresAt: c.upload.urlExpiresAt,
          },
          instruction:
            `PUT the file bytes directly to upload.url using method ${c.upload.method} and the ` +
            'returned headers (the bytes never transit MCP), then call encode_media with this source.',
        })
      })
  )

  reg(
    'encode_media',
    {
      description:
        'Enqueue image/audio/video processing. For the managed journey omit `destination` (outputs ' +
        'go to managed temporary storage) and omit `callback` (poll get_encoding_job instead); ' +
        '`caller` is derived from your key. Returns the job status — then poll get_encoding_job.',
      inputSchema: EncodeRequestSchema.shape as z.ZodRawShape,
    },
    async (args) =>
      runTool(caller, 'encode_media', async () => {
        const parsed = EncodeRequestSchema.safeParse(args)
        if (!parsed.success) return toolError('invalid_request', zodDetail(parsed.error))
        const result = await enqueueEncoding(caller, parsed.data, { via: 'mcp' })
        if (!result.ok) return enqueueToolError(result)
        return ok({
          jobId: result.jobId,
          status: result.status,
          next: 'Poll get_encoding_job with backoff until status is SUCCEEDED or FAILED.',
        })
      })
  )

  reg(
    'get_encoding_job',
    {
      description:
        'Poll a job and, on SUCCEEDED, retrieve the terminal outputs. Poll with backoff. On success ' +
        'download the COMPLETE output package (every outputs[] url). For HLS, download the whole ' +
        'prefix and preserve relative paths — the presigned master (.m3u8) url is NOT a permanent ' +
        'streaming endpoint; re-host the prefix under your own origin. Copy every output into your ' +
        'own storage before objectExpiresAt (managed storage is temporary, not archival).',
      inputSchema: { jobId: z.string().min(1) } as z.ZodRawShape,
    },
    async (args) =>
      runTool(caller, 'get_encoding_job', async () => {
        const result = await getEncodingJob(caller, String(args.jobId))
        if (!result.ok) return getJobToolError(result)
        return ok(result.body as unknown as Record<string, unknown>)
      })
  )

  return server
}

export function registerMcpRoute(app: FastifyInstance): void {
  app.post('/mcp', async (request, reply) => {
    const caller = await authenticate(request, reply)
    if (!caller) return reply

    // Stateless Streamable HTTP: a fresh server + transport per request, JSON response mode, no
    // session id. hijack() hands the raw socket to the SDK so Fastify doesn't also try to reply.
    reply.hijack()
    const server = buildMcpServer(caller)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    reply.raw.on('close', () => {
      void transport.close()
      void server.close()
    })
    try {
      await server.connect(transport)
      await transport.handleRequest(request.raw, reply.raw, request.body)
    } catch (err) {
      logEvent('mcp_request_failed', { error: err instanceof Error ? err.message : String(err) })
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { 'content-type': 'application/json' })
        reply.raw.end(
          JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'internal error' }, id: null })
        )
      }
    }
  })

  // Stateless: no server-initiated SSE stream and no session to delete — POST JSON-RPC only.
  app.get('/mcp', async (_request, reply) =>
    transportError(reply, 405, 'method not allowed: POST JSON-RPC to /mcp (stateless Streamable HTTP)')
  )
}
