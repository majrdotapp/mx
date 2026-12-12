/**
 * MCP adapter tests . The adapter is a THIN transport over operations.ts, so these
 * assert: the exact /mcp route + auth parity with HTTP (app.inject, no MCP handshake needed — auth
 * runs before dispatch), and every tool delegating to the SHARED operation with stable error codes,
 * tenant isolation, and via:"mcp" metering (driven through the SDK's in-memory Client↔Server pair).
 *
 * operations.ts is mocked, which also keeps this off Redis: importing the real module would open the
 * BullMQ queue connection at load (same reason discovery.test.ts avoids server.ts).
 */

import Fastify from 'fastify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const createManagedUpload = vi.hoisted(() => vi.fn())
const enqueueEncoding = vi.hoisted(() => vi.fn())
const getEncodingJob = vi.hoisted(() => vi.fn())
const resolveRequestCaller = vi.hoisted(() => vi.fn())
vi.mock('../src/operations', () => ({
  createManagedUpload,
  enqueueEncoding,
  getEncodingJob,
  resolveRequestCaller,
}))

// Sentry is mocked so Finding-2 tests can assert an unexpected exception is captured EXACTLY once.
const captureException = vi.hoisted(() => vi.fn())
vi.mock('../src/sentry', () => ({
  captureException,
  initSentry: vi.fn(),
  flushSentry: vi.fn(),
}))

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import { buildMcpServer, registerMcpRoute } from '../src/mcp'
import { buildUsageEvent } from '../src/metering'

const IDENTITY = { account: 'acme-co', product: 'acme' }
const CALLER = { identity: IDENTITY }
const initReq = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } },
}

function buildApp() {
  const app = Fastify({ logger: false })
  registerMcpRoute(app)
  return app
}

/** Connect an SDK client to a fresh per-caller server over an in-memory pair (drives the real tool
 *  handlers with the mocked operations). */
async function connect(caller = CALLER) {
  const [clientT, serverT] = InMemoryTransport.createLinkedPair()
  const server = buildMcpServer(caller)
  await server.connect(serverT)
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(clientT)
  return client
}

beforeEach(() => {
  createManagedUpload.mockReset()
  enqueueEncoding.mockReset()
  getEncodingJob.mockReset()
  resolveRequestCaller.mockReset()
  captureException.mockReset()
})

describe('MCP route + auth parity (HTTP layer, app.inject)', () => {
  it('serves POST /mcp exactly and reaches the transport with a valid key (no redirect)', async () => {
    resolveRequestCaller.mockResolvedValue({ kind: 'identified', identity: IDENTITY })
    const app = buildApp()
    const res = await app.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        authorization: 'Bearer good',
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      payload: JSON.stringify(initReq),
    })
    expect(res.statusCode).toBe(200) // initialize handled by the stateless transport, not a 3xx/404
    expect(res.body).toContain('serverInfo')
    await app.close()
  })

  it('GET /mcp → 405 (stateless: POST JSON-RPC only, no server-initiated stream)', async () => {
    const app = buildApp()
    const res = await app.inject({ method: 'GET', url: '/mcp' })
    expect(res.statusCode).toBe(405)
    await app.close()
  })

  for (const [verdict, status] of [
    [{ kind: 'unauthorized' }, 401], // missing/invalid key
    [{ kind: 'unconfigured' }, 503],
  ] as const) {
    it(`auth parity: ${verdict.kind} verdict → ${status}`, async () => {
      resolveRequestCaller.mockResolvedValue(verdict)
      const app = buildApp()
      const res = await app.inject({
        method: 'POST',
        url: '/mcp',
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify(initReq),
      })
      expect(res.statusCode).toBe(status)
      await app.close()
    })
  }

  it('auth parity: forbidden verdict → transport 403 problem+json before any JSON-RPC', async () => {
    // Per-service key scopes: a valid-but-elsewhere-scoped key is refused at the transport
    // POST with the shared machine-remediable 403 — byte-identical body to the HTTP surface
    // (one shared builder), insufficient_scope header, no connect-then-fail, no tool errors.
    resolveRequestCaller.mockResolvedValue({
      kind: 'forbidden',
      identity: { account: 'beta', product: 'seo-tester-1', scopes: ['seo'] },
    })
    const app = buildApp()
    const res = await app.inject({
      method: 'POST',
      url: '/mcp',
      headers: { authorization: 'Bearer x', 'content-type': 'application/json' },
      payload: JSON.stringify(initReq),
    })
    expect(res.statusCode).toBe(403)
    expect(res.headers['content-type']).toContain('application/problem+json')
    expect(res.headers['www-authenticate']).toBe(
      'Bearer error="insufficient_scope", scope="media-encoding"'
    )
    const body = JSON.parse(res.body)
    expect(body.code).toBe('insufficient_service_scope')
    expect(body.required_scope).toBe('media-encoding')
    expect(body.granted_scopes).toEqual(['seo'])
    expect(body.type).toBe('https://majr.app/problems/insufficient-service-scope')
    await app.close()
  })

  it('auth parity: quota verdict → transport 429 problem+json + Retry-After before any JSON-RPC', async () => {
    // The platform's free-tier meter: a real key over quota is refused at the transport POST with
    // the shared 429 (one shared builder, byte-identical to the HTTP surface), counting down to
    // the reset. Never a 401 (nothing to rotate), never a 503 (nothing to retry shortly).
    const resetsAt = Date.now() + 3600_000
    resolveRequestCaller.mockResolvedValue({ kind: 'quota', block: { reason: 'account_quota', resetsAt } })
    const app = buildApp()
    const res = await app.inject({
      method: 'POST',
      url: '/mcp',
      headers: { authorization: 'Bearer x', 'content-type': 'application/json' },
      payload: JSON.stringify(initReq),
    })
    expect(res.statusCode).toBe(429)
    expect(res.headers['content-type']).toContain('application/problem+json')
    expect(Number(res.headers['retry-after'])).toBeGreaterThanOrEqual(3599)
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(3600)
    const body = JSON.parse(res.body)
    expect(body.code).toBe('free_tier_quota')
    expect(body.type).toBe('https://majr.app/problems/free-tier-quota')
    expect(body.reason).toBe('account_quota')
    await app.close()
  })

  it('auth parity: retry verdict → 503 + Retry-After (never "rotate your key")', async () => {
    resolveRequestCaller.mockResolvedValue({ kind: 'retry' })
    const app = buildApp()
    const res = await app.inject({
      method: 'POST',
      url: '/mcp',
      headers: { authorization: 'Bearer x', 'content-type': 'application/json' },
      payload: JSON.stringify(initReq),
    })
    expect(res.statusCode).toBe(503)
    // The retry verdict only exists pre-first-load, so the header advertises the COLD retry
    // cadence (1s) — not the 10s outage cooldown, which would tell clients to wait ten times
    // longer than the cache actually does.
    expect(res.headers['retry-after']).toBe('1')
    await app.close()
  })
})

describe('tools delegate to the shared operations (in-memory client)', () => {
  it('lists exactly the three tools with contract-shaped input schemas', async () => {
    const client = await connect()
    const { tools } = await client.listTools()
    const names = tools.map((t) => t.name).sort()
    expect(names).toEqual(['create_upload', 'encode_media', 'get_encoding_job'])
    const encode = tools.find((t) => t.name === 'encode_media')!
    // schema matches the contract's required fields (single-sourced from EncodeRequestSchema.shape)
    expect(Object.keys(encode.inputSchema.properties ?? {})).toEqual(
      expect.arrayContaining(['jobId', 'contentType', 'source'])
    )
    const upload = tools.find((t) => t.name === 'create_upload')!
    // create_upload's whole body is optional (registered as UploadRequestSchema.default({}) so an
    // omitted `arguments` validates): it advertises an object schema with no required field.
    expect(upload.inputSchema.type).toBe('object')
    expect(upload.inputSchema.required ?? []).toEqual([])
    await client.close()
  })

  it('create_upload calls createManagedUpload and returns the presigned URL (bytes never transit MCP)', async () => {
    createManagedUpload.mockResolvedValue({
      ok: true,
      contract: {
        uploadId: 'up1',
        source: { bucket: 'scratch', key: 'uploads/acme-co/acme/up1' },
        upload: { url: 'https://s3/put?sig=1', method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, urlExpiresAt: 'T' },
      },
    })
    const client = await connect()
    const res = await client.callTool({ name: 'create_upload', arguments: { contentType: 'image/jpeg' } })
    expect(createManagedUpload).toHaveBeenCalledWith(CALLER, { contentType: 'image/jpeg' })
    const out = res.structuredContent as any
    expect(out.upload.url).toBe('https://s3/put?sig=1')
    expect(out.upload.method).toBe('PUT')
    // the ONLY transfer instruction is a direct PUT to the URL — no bytes field, no upload body
    expect(JSON.stringify(out)).toMatch(/PUT the file bytes directly/)
    expect(out).not.toHaveProperty('bytes')
    expect(out).not.toHaveProperty('body')
    await client.close()
  })

  it('encode_media calls enqueueEncoding with the parsed request AND via:"mcp"', async () => {
    enqueueEncoding.mockResolvedValue({ ok: true, jobId: 'job-1', status: 'QUEUED' })
    const client = await connect()
    const res = await client.callTool({
      name: 'encode_media',
      arguments: { jobId: 'job-1', contentType: 'image/jpeg', source: { bucket: 'scratch', key: 'uploads/acme-co/acme/up1' } },
    })
    expect(enqueueEncoding).toHaveBeenCalledTimes(1)
    const [caller, req, opts] = enqueueEncoding.mock.calls[0]
    expect(caller).toEqual(CALLER)
    expect(req).toMatchObject({ jobId: 'job-1', contentType: 'image/jpeg' })
    expect(opts).toEqual({ via: 'mcp' }) // transport attribution
    expect((res.structuredContent as any).status).toBe('QUEUED')
    await client.close()
  })

  it('get_encoding_job calls getEncodingJob and returns the terminal body', async () => {
    getEncodingJob.mockResolvedValue({
      ok: true,
      body: { jobId: 'job-1', status: 'SUCCEEDED', primaryPlayback: { kind: 'image', path: 'p' }, outputs: [], storage: 'managed-temporary' },
    })
    const client = await connect()
    const res = await client.callTool({ name: 'get_encoding_job', arguments: { jobId: 'job-1' } })
    expect(getEncodingJob).toHaveBeenCalledWith(CALLER, 'job-1')
    expect((res.structuredContent as any).status).toBe('SUCCEEDED')
    expect(res.isError).toBeFalsy()
    await client.close()
  })
})

describe('stable error-code preservation (one taxonomy across transports)', () => {
  const enqueueCases: [string, string][] = [
    ['managed_job_id_in_use', 'managed_job_id_in_use'],
    ['source_not_found', 'source_not_found'],
    ['managed_storage_unavailable', 'managed_storage_unavailable'],
    ['callback_delivery_unavailable', 'callback_delivery_unavailable'],
  ]
  for (const [err, code] of enqueueCases) {
    it(`encode_media surfaces ${err} as isError with code=${code}`, async () => {
      enqueueEncoding.mockResolvedValue({ ok: false, error: err, detail: 'd' })
      const client = await connect()
      const res = await client.callTool({
        name: 'encode_media',
        arguments: { jobId: 'job-1', contentType: 'image/jpeg', source: { bucket: 's', key: 'k' } },
      })
      expect(res.isError).toBe(true)
      expect((res.structuredContent as any).code).toBe(code)
      await client.close()
    })
  }

  const jobCases: [string, string][] = [
    ['outputs_expired', 'managed_outputs_expired'],
    ['outputs_incomplete', 'managed_outputs_incomplete'],
    ['outputs_truncated', 'managed_outputs_truncated'],
    ['not_found', 'not_found'],
  ]
  for (const [err, code] of jobCases) {
    it(`get_encoding_job surfaces ${err} as isError with code=${code}`, async () => {
      getEncodingJob.mockResolvedValue({ ok: false, error: err })
      const client = await connect()
      const res = await client.callTool({ name: 'get_encoding_job', arguments: { jobId: 'job-1' } })
      expect(res.isError).toBe(true)
      expect((res.structuredContent as any).code).toBe(code)
      await client.close()
    })
  }

  it('cross-tenant poll isolation: a not_found result never reveals another tenant’s job', async () => {
    getEncodingJob.mockResolvedValue({ ok: false, error: 'not_found' })
    const client = await connect()
    const res = await client.callTool({ name: 'get_encoding_job', arguments: { jobId: 'someone-elses-job' } })
    expect(res.isError).toBe(true)
    expect((res.structuredContent as any).code).toBe('not_found')
    // no outputs / manifest leak in the error payload
    expect(JSON.stringify(res.structuredContent)).not.toMatch(/outputs|manifest/)
    await client.close()
  })
})

describe('create_upload accepts omitted / empty / contentType arguments (real protocol)', () => {
  const CONTRACT = {
    ok: true,
    contract: {
      uploadId: 'up1',
      source: { bucket: 'scratch', key: 'uploads/acme-co/acme/up1' },
      upload: { url: 'https://s3/put?sig=1', method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, urlExpiresAt: 'T' },
    },
  }

  // (1) omitted arguments, (2) explicit {}: both must reach the operation with an empty upload body.
  for (const [label, params] of [
    ['omitted arguments', { name: 'create_upload' }],
    ['explicit {}', { name: 'create_upload', arguments: {} }],
  ] as const) {
    it(`tools/call with ${label} succeeds and invokes exactly one upload operation`, async () => {
      createManagedUpload.mockResolvedValue(CONTRACT)
      const client = await connect()
      const res = await client.callTool(params as any)
      expect(res.isError).toBeFalsy()
      // (5) exactly one upload operation invoked, with the empty (defaulted) body — same op as HTTP.
      expect(createManagedUpload).toHaveBeenCalledTimes(1)
      expect(createManagedUpload).toHaveBeenCalledWith(CALLER, {})
      // (6) returned contract matches the HTTP operation's contract.
      expect(res.structuredContent).toMatchObject({
        uploadId: 'up1',
        source: { bucket: 'scratch', key: 'uploads/acme-co/acme/up1' },
        upload: { url: 'https://s3/put?sig=1', method: 'PUT' },
      })
      await client.close()
    })
  }

  it('(3) optional contentType succeeds and is forwarded to the operation', async () => {
    createManagedUpload.mockResolvedValue(CONTRACT)
    const client = await connect()
    const res = await client.callTool({ name: 'create_upload', arguments: { contentType: 'image/png' } })
    expect(res.isError).toBeFalsy()
    expect(createManagedUpload).toHaveBeenCalledWith(CALLER, { contentType: 'image/png' })
    await client.close()
  })

  it('(4) malformed input fails deliberately (wrong type / unknown key) and never invokes the operation', async () => {
    createManagedUpload.mockResolvedValue(CONTRACT)
    const client = await connect()
    // "deliberate failure" = a protocol rejection OR an isError result — either way, not a success.
    const failed = async (args: unknown) => {
      try {
        const res = await client.callTool({ name: 'create_upload', arguments: args as any })
        return !!res.isError
      } catch {
        return true
      }
    }
    expect(await failed({ contentType: 123 })).toBe(true) // wrong type
    expect(await failed({ bogus: true })).toBe(true) // unknown key (strict contract preserved)
    expect(createManagedUpload).not.toHaveBeenCalled()
    await client.close()
  })
})

describe('unexpected operation failures → captured once, sanitized (no internal leak)', () => {
  // A realistic dependency failure whose message embeds a credential + a Redis URL.
  const SECRET = 'redis://:sup3rs3cret@10.1.2.3:6379'
  const RAW = `ECONNREFUSED ${SECRET} while listing managed outputs`
  const cases = [
    { tool: 'create_upload', args: { contentType: 'image/png' }, arm: () => createManagedUpload.mockRejectedValue(new Error(RAW)) },
    { tool: 'encode_media', args: { jobId: 'j', contentType: 'image/png', source: { bucket: 's', key: 'k' } }, arm: () => enqueueEncoding.mockRejectedValue(new Error(RAW)) },
    { tool: 'get_encoding_job', args: { jobId: 'j' }, arm: () => getEncodingJob.mockRejectedValue(new Error(RAW)) },
  ] as const

  for (const c of cases) {
    it(`${c.tool}: unexpected throw → internal_error, no raw text, Sentry-captured exactly once`, async () => {
      c.arm()
      const client = await connect()
      const res = await client.callTool({ name: c.tool, arguments: c.args as any })
      // valid MCP tool-execution response (isError), no success payload
      expect(res.isError).toBe(true)
      const sc = res.structuredContent as any
      expect(sc.code).toBe('internal_error')
      expect(sc.message).toBe('The service could not complete the request. Retry later.')
      expect(sc).not.toHaveProperty('uploadId')
      expect(sc).not.toHaveProperty('jobId')
      expect(sc).not.toHaveProperty('status')
      // the raw exception text — with the fake credential + Redis URL — never reaches the client
      const whole = JSON.stringify(res)
      expect(whole).not.toContain(SECRET)
      expect(whole).not.toContain('redis://')
      expect(whole).not.toContain('ECONNREFUSED')
      // captured EXACTLY once (no double-capture: our tool result resolves the request, so onError never fires)
      expect(captureException).toHaveBeenCalledTimes(1)
      const [, ctx] = captureException.mock.calls[0]
      expect(ctx.tags).toMatchObject({ surface: 'mcp', tool: c.tool })
      expect(ctx.extra).toMatchObject({ account: 'acme-co', product: 'acme' })
      await client.close()
    })
  }

  it('KNOWN application errors still pass through with their stable codes (not swallowed as internal_error)', async () => {
    enqueueEncoding.mockResolvedValue({ ok: false, error: 'managed_job_id_in_use', detail: 'd' })
    const client = await connect()
    const res = await client.callTool({
      name: 'encode_media',
      arguments: { jobId: 'j', contentType: 'image/png', source: { bucket: 's', key: 'k' } },
    })
    expect(res.isError).toBe(true)
    expect((res.structuredContent as any).code).toBe('managed_job_id_in_use')
    expect(captureException).not.toHaveBeenCalled() // an expected result is NOT an exception
    await client.close()
  })
})

describe('metering attribution (via)', () => {
  it('via:"mcp" is carried on the usage event; omitting it stays "http" (HTTP unchanged)', () => {
    const base = { attribution: IDENTITY, contentType: 'image/jpeg', outcome: 'SUCCEEDED' as const }
    expect(buildUsageEvent({ ...base, via: 'mcp' }).via).toBe('mcp')
    expect(buildUsageEvent(base).via).toBe('http')
  })
})
