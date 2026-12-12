/**
 * MCP cold-start acceptance against docker-compose (Redis + MinIO + the exact
 * Dockerfile-image worker). A REAL MCP client (SDK Client + StreamableHTTPClientTransport) connects
 * to a locally-listening media-encoding server's /mcp with a per-product beta key and drives the
 * documented journey for image / audio / video:
 *
 *   connect /mcp -> list tools (exactly 3) -> create_upload -> PUT bytes DIRECTLY -> encode_media
 *   -> poll get_encoding_job -> download + verify every output (HLS whole-prefix for video).
 *
 * Plus the parity checks: GET /mcp -> 405, missing/invalid key -> rejected, stable error CODES,
 * cross-tenant isolation, via:"mcp" metering attribution, and the transport-invariant reservation
 * fingerprint (an identical HTTP re-POST of an MCP-created job is idempotent).
 *
 *   docker compose --profile image-test up -d --build
 *   npx tsx scripts/e2e-mcp.ts
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import * as os from 'node:os'
import * as path from 'node:path'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

// --- env MUST be set before importing any src module (config reads env at import) ---
const DEFAULTS: Record<string, string> = {
  REDIS_URL: 'redis://127.0.0.1:6380',
  S3_ENDPOINT: 'http://localhost:9100',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY: 'minioadmin',
  S3_SECRET_KEY: 'minioadmin',
  S3_FORCE_PATH_STYLE: 'true',
  SCRATCH_BUCKET: 'scratch',
  ALLOWED_SOURCE_BUCKETS: 'uploads,scratch',
  ALLOWED_DESTINATION_BUCKETS: 'public,scratch',
  UPLOAD_PRESIGN_TTL_SECONDS: '900',
  OUTPUT_PRESIGN_TTL_SECONDS: '3600',
  SCRATCH_OBJECT_TTL_SECONDS: '259200',
  KEY_MAP_URL: 'http://localhost:8790/keys',
  KEY_MAP_TOKEN: 'e2e-key-map-secret',
  LOG_LEVEL: 'warn',
}
for (const [k, v] of Object.entries(DEFAULTS)) if (!process.env[k]) process.env[k] = v

const KEY_MAP_PORT = 8790
const sha256hex = (s: string) => createHash('sha256').update(s).digest('hex')
const ACME = { key: 'e2e-acme-key-8f3a', account: 'acme-co', product: 'acme' } // gitleaks:allow (fake test key)
const RIVAL = { key: 'e2e-rival-key-2b7c', account: 'rival-co', product: 'rival' } // gitleaks:allow (fake test key)
const KEY_MAP_BODY = JSON.stringify({
  keys: {
    [sha256hex(ACME.key)]: { account: ACME.account, product: ACME.product },
    [sha256hex(RIVAL.key)]: { account: RIVAL.account, product: RIVAL.product },
  },
})

let failures = 0
function fail(msg: string): never {
  console.error('  ✗', msg)
  failures++
  throw new Error(msg)
}
function ok(msg: string): void {
  console.log('  ✓', msg)
}
function assert(cond: unknown, msg: string): void {
  if (!cond) fail(msg)
  else ok(msg)
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const enc = encodeURIComponent

function ffmpeg(args: string[]): void {
  execFileSync('ffmpeg', ['-y', ...args], { stdio: 'ignore' })
}

type Media = {
  type: 'image' | 'audio' | 'video'
  contentType: string
  ext: string
  gen: (out: string) => void
  kind: 'image' | 'audio' | 'hls'
  poster: boolean
}
const MEDIA: Media[] = [
  { type: 'image', contentType: 'image/png', ext: 'png', kind: 'image', poster: false,
    gen: (o) => ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=1', '-frames:v', '1', o]) },
  { type: 'audio', contentType: 'audio/wav', ext: 'wav', kind: 'audio', poster: false,
    gen: (o) => ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', o]) },
  { type: 'video', contentType: 'video/mp4', ext: 'mp4', kind: 'hls', poster: true,
    gen: (o) => ffmpeg(['-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=15', '-f', 'lavfi',
      '-i', 'sine=frequency=440:duration=2', '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', o]) },
]

type ToolCall = { isError: boolean; data: Record<string, any> | undefined }

async function main(): Promise<void> {
  const keyServer = createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${process.env.KEY_MAP_TOKEN}`) {
      res.writeHead(401).end()
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end(KEY_MAP_BODY)
  })
  await new Promise<void>((r) => keyServer.listen(KEY_MAP_PORT, () => r()))

  const { app } = await import('../src/server')
  const { encodeQueue } = await import('../src/queue')
  const { internalJobId } = await import('../src/auth')
  const { Job } = await import('bullmq')

  await app.listen({ host: '127.0.0.1', port: 0 })
  const addr = app.server.address() as AddressInfo
  const base = `http://127.0.0.1:${addr.port}`
  const mcpUrl = new URL(`${base}/mcp`)

  const connect = async (key?: string): Promise<Client> => {
    const transport = new StreamableHTTPClientTransport(mcpUrl, {
      requestInit: { headers: key ? { authorization: `Bearer ${key}` } : {} },
    })
    const client = new Client({ name: 'e2e-mcp', version: '1.0.0' })
    await client.connect(transport)
    return client
  }
  const call = async (client: Client, name: string, args: Record<string, unknown>): Promise<ToolCall> => {
    const res: any = await client.callTool({ name, arguments: args })
    const text = res?.content?.find((c: any) => c?.type === 'text')?.text
    const data = res?.structuredContent ?? (text ? JSON.parse(text) : undefined)
    return { isError: !!res?.isError, data }
  }

  const dir = mkdtempSync(path.join(os.tmpdir(), 'menc-e2e-mcp-'))
  const tenantPrefix = (kind: 'uploads' | 'outputs', jobId = '') =>
    `${kind}/${enc(ACME.account)}/${enc(ACME.product)}/${jobId}`

  // ---- auth parity over the REAL transport ----
  console.log('\n[auth] parity over Streamable HTTP')
  let missingRejected = false
  try { await (await connect(undefined)).close() } catch { missingRejected = true }
  assert(missingRejected, 'connect with NO key is rejected (401 at the transport initialize)')
  let invalidRejected = false
  try { await (await connect('not-a-real-key')).close() } catch { invalidRejected = true }
  assert(invalidRejected, 'connect with an INVALID key is rejected (401)')

  // ---- exact route + no redirect ----
  console.log('\n[route] exact /mcp, GET -> 405, no redirect')
  const getRes = await fetch(mcpUrl, { method: 'GET', headers: { authorization: `Bearer ${ACME.key}` }, redirect: 'manual' })
  assert(getRes.status === 405, `GET /mcp -> 405 (got ${getRes.status})`)
  assert(getRes.status < 300 || getRes.status >= 400, 'GET /mcp is not a redirect (no 3xx)')

  // ---- discover exactly the three tools ----
  console.log('\n[discovery] tools')
  const client = await connect(ACME.key)
  const tools = (await client.listTools()).tools.map((t) => t.name).sort()
  assert(
    JSON.stringify(tools) === JSON.stringify(['create_upload', 'encode_media', 'get_encoding_job']),
    `exactly the 3 tools are advertised: ${tools.join(', ')}`
  )

  let lastAcmeJob = ''
  for (const m of MEDIA) {
    console.log(`\n[${m.type}] MCP cold-start journey`)
    const jobId = `mcp-${m.type}-${process.pid}-${Math.floor(process.hrtime()[1])}`
    lastAcmeJob = jobId

    // 1. create_upload — bytes must NOT be in the tool result
    const up = await call(client, 'create_upload', { contentType: m.contentType })
    assert(!up.isError && !!up.data?.upload?.url, 'create_upload returns an upload URL')
    assert(String(up.data!.source.key).startsWith(tenantPrefix('uploads')), 'upload key is tenant-scoped')
    assert(up.data!.upload.method === 'PUT', 'upload.method is PUT')
    assert(!/[A-Za-z0-9+/]{200,}={0,2}/.test(JSON.stringify(up.data)), 'no media bytes embedded in the create_upload result')

    // 2. PUT bytes DIRECTLY to the presigned URL (never through MCP)
    const srcFile = path.join(dir, `s.${m.ext}`)
    m.gen(srcFile)
    const bytes = readFileSync(srcFile)
    const put = await fetch(up.data!.upload.url, { method: up.data!.upload.method, headers: up.data!.upload.headers, body: bytes })
    assert(put.ok, `direct presigned PUT of ${bytes.length} bytes -> ${put.status} (bytes bypass MCP)`)

    // 3. encode_media
    const encoded = await call(client, 'encode_media', { jobId, contentType: m.contentType, source: up.data!.source })
    assert(!encoded.isError && ['QUEUED', 'PROCESSING'].includes(encoded.data?.status), `encode_media -> ${encoded.data?.status}`)
    assert(encoded.data!.jobId === jobId, 'encode_media echoes the jobId')

    // 4. poll get_encoding_job to terminal
    let body: Record<string, any> | null = null
    const deadline = Date.now() + 180_000
    while (Date.now() < deadline) {
      const g = await call(client, 'get_encoding_job', { jobId })
      if (g.data?.status === 'SUCCEEDED') { body = g.data; break }
      if (g.data?.status === 'FAILED') fail(`job FAILED: ${g.data.error}`)
      await sleep(1000)
    }
    if (!body) fail('MCP poll timed out waiting for SUCCEEDED')
    ok('get_encoding_job reached SUCCEEDED')

    // 5. structured result
    assert(body.manifest?.type === m.type, `manifest.type === ${m.type}`)
    assert(body.primaryPlayback?.kind === m.kind, `primaryPlayback.kind === ${m.kind}`)
    assert(body.storage === 'managed-temporary', "storage === 'managed-temporary'")
    if (m.poster) assert(String(body.poster?.path).endsWith('/poster.webp'), 'poster labeled poster.webp')
    const outputs = body.outputs as { path: string; bytes: number; url: string; urlExpiresAt: string; objectExpiresAt: string }[]
    assert(Array.isArray(outputs) && outputs.length > 0, `outputs is a non-empty inventory (${outputs.length})`)
    for (const o of outputs) {
      if (!(o.path && o.bytes > 0 && o.url && o.urlExpiresAt && o.objectExpiresAt)) fail(`output missing a field: ${JSON.stringify(o)}`)
      if (Date.parse(o.urlExpiresAt) > Date.parse(o.objectExpiresAt)) fail(`urlExpiresAt after objectExpiresAt: ${o.path}`)
      if (!o.path.startsWith(tenantPrefix('outputs', jobId))) fail(`output escapes tenant prefix: ${o.path}`)
    }
    assert(!JSON.stringify(body).includes('"expiresAt"'), 'no ambiguous "expiresAt" in the response')
    ok('every output: path/bytes/url/urlExpiresAt/objectExpiresAt, tenant-scoped, url<=object')

    // 6. download every output; HLS whole-prefix for video
    const paths = outputs.map((o) => o.path)
    let dl = 0
    let master = ''
    for (const o of outputs) {
      const g = await fetch(o.url)
      if (!g.ok) fail(`presigned GET ${o.path} -> ${g.status}`)
      const buf = new Uint8Array(await g.arrayBuffer())
      if (!buf.byteLength) fail(`empty download for ${o.path}`)
      dl += buf.byteLength
      if (m.type === 'video' && o.path === body.primaryPlayback.path) master = Buffer.from(buf).toString('utf8')
    }
    ok(`downloaded all ${outputs.length} outputs (${dl} bytes)`)
    if (m.type === 'video') {
      assert(master.includes('#EXTM3U'), 'master is a valid m3u8')
      // every RELATIVE ref in the master (variant playlists) resolves to a listed object; and each
      // variant's segments are present too.
      const rel = master.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
      const prefix = body.primaryPlayback.path.slice(0, body.primaryPlayback.path.lastIndexOf('/') + 1)
      for (const r of rel) assert(paths.includes(prefix + r), `HLS master references a listed object: ${r}`)
      assert(paths.some((p) => p.endsWith('.ts')), 'HLS: segments (.ts) present in inventory')
      assert(paths.includes(body.poster.path), 'HLS: poster present in inventory')
      ok('HLS whole-prefix: every referenced variant + segment exists')
    }

    // 7. via:"mcp" metering attribution stamped on the persisted job
    const persisted = await Job.fromId(encodeQueue, internalJobId({ account: ACME.account, product: ACME.product }, jobId))
    assert((persisted?.data as any)?.via === 'mcp', "persisted job is stamped via='mcp' (metering attribution)")

    // 8. stable error code over MCP: reshaping a reserved jobId -> managed_job_id_in_use tool error
    const reshaped = await call(client, 'encode_media', {
      jobId,
      contentType: m.contentType,
      source: { bucket: 'scratch', key: `uploads/${ACME.account}/${ACME.product}/other-${process.pid}` },
    })
    assert(reshaped.isError && reshaped.data?.code === 'managed_job_id_in_use', 'reshaped jobId -> isError with code managed_job_id_in_use')

    // 9. transport-invariant fingerprint: an identical HTTP re-POST of the MCP job is idempotent
    const httpIdem = await app.inject({
      method: 'POST', url: '/v1/encode',
      headers: { authorization: `Bearer ${ACME.key}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ jobId, contentType: m.contentType, source: up.data!.source }),
    })
    assert([200, 202].includes(httpIdem.statusCode) && httpIdem.json().status === 'SUCCEEDED',
      'identical HTTP re-POST of the MCP-created job is idempotent SUCCEEDED (fingerprint is transport-invariant)')
  }

  // 10. cross-tenant isolation: RIVAL cannot poll ACME's job
  console.log('\n[isolation] cross-tenant')
  const rival = await connect(RIVAL.key)
  const rivalPoll = await call(rival, 'get_encoding_job', { jobId: lastAcmeJob })
  assert(rivalPoll.isError && rivalPoll.data?.code === 'not_found', "rival's get_encoding_job on acme's job -> not_found (no existence leak)")
  await rival.close()

  await client.close()
  rmSync(dir, { recursive: true, force: true })
  const { closeSnapshotConnection } = await import('../src/snapshot')
  const { closeReservationConnection } = await import('../src/reservation')
  await closeSnapshotConnection()
  await closeReservationConnection()
  await encodeQueue.close()
  await app.close()
  keyServer.close()
  if (failures > 0) fail(`${failures} assertion(s) failed`)
  console.log('\nE2E-MCP PASS — image, audio, video over a real MCP client')
  process.exit(0)
}

main().catch((err) => {
  console.error('\nE2E-MCP FAIL:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
