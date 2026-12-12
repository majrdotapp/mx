/**
 * Managed-storage E2E against docker-compose (Redis + MinIO + the exact
 * Dockerfile-image worker). Drives the REAL HTTP surface (app.inject) as two per-product API
 * keys, so it exercises the same code path the routes + MCP tools share. For each of image /
 * audio / video it proves the full journey and the isolation + durability guarantees:
 *
 *   POST /v1/uploads -> presigned PUT of real bytes -> POST /v1/encode (no destination, no
 *   callback, no caller) -> poll GET /v1/jobs/{id} -> structured managed result -> download every
 *   presigned output -> re-poll proves URL refresh -> cross-tenant denial -> fresh-process poll.
 *
 * Prereqs (this script sets sane defaults for all of them; override via env):
 *   docker compose --profile image-test up -d --build
 *   npm run e2e:managed
 */

import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'

import { S3Client, ListObjectsV2Command, DeleteObjectCommand } from '@aws-sdk/client-s3'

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
  SCRATCH_OBJECT_TTL_SECONDS: '259200', // 3 days — mirrors the bucket lifecycle rule
  KEY_MAP_URL: 'http://localhost:8790/keys',
  KEY_MAP_TOKEN: 'e2e-key-map-secret',
  LOG_LEVEL: 'warn',
}
for (const [k, v] of Object.entries(DEFAULTS)) if (!process.env[k]) process.env[k] = v

const KEY_MAP_PORT = 8790
const sha256hex = (s: string) => createHash('sha256').update(s).digest('hex')

// Two per-product keys resolved through the key-map server below.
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

function ffmpeg(args: string[]): void {
  execFileSync('ffmpeg', ['-y', ...args], { stdio: 'ignore' })
}

type Media = {
  type: 'image' | 'audio' | 'video'
  contentType: string
  ext: string
  gen: (out: string) => void
  kind: 'image' | 'audio' | 'hls'
  primaryEnds: string
  poster: boolean
}

const MEDIA: Media[] = [
  {
    type: 'image',
    contentType: 'image/png',
    ext: 'png',
    gen: (o) => ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=1', '-frames:v', '1', o]),
    kind: 'image',
    primaryEnds: '/image.webp',
    poster: false,
  },
  {
    type: 'audio',
    contentType: 'audio/wav',
    ext: 'wav',
    gen: (o) => ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', o]),
    kind: 'audio',
    primaryEnds: '/audio.m4a',
    poster: false,
  },
  {
    type: 'video',
    contentType: 'video/mp4',
    ext: 'mp4',
    gen: (o) =>
      ffmpeg([
        '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=15',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
        '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', o,
      ]),
    kind: 'hls',
    primaryEnds: '/playlist.m3u8',
    poster: true,
  },
]

async function main(): Promise<void> {
  // Key-map server: the key map the identity cache fetches (bearer = KEY_MAP_TOKEN).
  const keyServer = createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${process.env.KEY_MAP_TOKEN}`) {
      res.writeHead(401).end()
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end(KEY_MAP_BODY)
  })
  await new Promise<void>((r) => keyServer.listen(KEY_MAP_PORT, () => r()))

  // Dynamic imports AFTER env is set.
  const { app } = await import('../src/server')
  const { encodeQueue } = await import('../src/queue')
  const { internalJobId } = await import('../src/auth')
  const { Job } = await import('bullmq')

  type Res = Awaited<ReturnType<typeof app.inject>>
  const api = (method: 'GET' | 'POST', url: string, key: string, body?: unknown): Promise<Res> =>
    app.inject({
      method,
      url,
      headers: {
        authorization: `Bearer ${key}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { payload: JSON.stringify(body) } : {}),
    })

  const tenantPrefix = (kind: 'uploads' | 'outputs', jobId = '') =>
    `${kind}/${encodeURIComponent(ACME.account)}/${encodeURIComponent(ACME.product)}/${jobId}`

  const dir = mkdtempSync(path.join(os.tmpdir(), 'menc-e2e-managed-'))

  // A direct S3 client (same MinIO the service uses) to inspect the scratch bucket out-of-band.
  const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY!, secretAccessKey: process.env.S3_SECRET_KEY! },
  })
  const countReadinessSentinels = async (): Promise<number> => {
    const out = await s3.send(
      new ListObjectsV2Command({ Bucket: process.env.SCRATCH_BUCKET!, Prefix: '_readiness/' })
    )
    return (out.Contents ?? []).length
  }

  // ---- discovery honesty: the video instruction is present and makes no streamable claim ----
  console.log('\n[discovery] llms.txt managed-storage guidance')
  const llms = (await app.inject({ method: 'GET', url: '/llms.txt' })).body
  const llmsLc = llms.toLowerCase()
  assert(llmsLc.includes('download the whole prefix'), 'llms.txt tells agents to download the whole prefix')
  assert(llmsLc.includes('not a directly streamable'), 'llms.txt states HLS is not directly streamable')
  assert(!/stream the (presigned )?master/i.test(llms), 'llms.txt never claims the master is streamable')

  // ---- The active capability probe runs against the REAL MinIO before minting ----
  console.log('\n[probe] active scratch capability probe')
  const probeUpload = await api('POST', '/v1/uploads', ACME.key, {})
  // A 201 means ensureScratchReady passed — the static checks AND the PUT/LIST/GET/DELETE sentinel
  // round-trip against MinIO with the service's own credentials.
  assert(probeUpload.statusCode === 201, `/v1/uploads 201 ⇒ active MinIO probe passed (got ${probeUpload.statusCode})`)
  // …and the probe cleaned up after itself — no sentinel left under the private _readiness/ prefix.
  assert((await countReadinessSentinels()) === 0, 'probe sentinel cleaned up (_readiness/ is empty)')

  for (const m of MEDIA) {
    console.log(`\n[${m.type}] managed journey`)
    const jobId = `e2e-${m.type}-${process.pid}-${Math.floor(process.hrtime()[1])}`

    // 1. create the managed upload
    const upRes = await api('POST', '/v1/uploads', ACME.key, { contentType: m.contentType })
    assert(upRes.statusCode === 201, `POST /v1/uploads -> 201 (got ${upRes.statusCode})`)
    const contract = upRes.json() as {
      uploadId: string
      source: { bucket: string; key: string }
      upload: { url: string; method: string; headers: Record<string, string>; urlExpiresAt: string }
    }
    assert(contract.source.key.startsWith(tenantPrefix('uploads')), 'upload key is tenant-scoped')
    assert(contract.upload.method === 'PUT', 'upload.method is PUT')
    assert(typeof contract.upload.urlExpiresAt === 'string', 'upload.urlExpiresAt present')

    // 2. PUT real bytes to the presigned URL, using the returned method + headers
    const srcFile = path.join(dir, `source.${m.ext}`)
    m.gen(srcFile)
    const bytes = readFileSync(srcFile)
    const put = await fetch(contract.upload.url, {
      method: contract.upload.method,
      headers: contract.upload.headers,
      body: bytes,
    })
    assert(put.ok, `presigned PUT of ${bytes.length} bytes -> ${put.status}`)

    // 3. encode: source only — no destination, no callback, no caller
    const encRes = await api('POST', '/v1/encode', ACME.key, {
      jobId,
      contentType: m.contentType,
      source: contract.source,
    })
    assert(encRes.statusCode === 202, `POST /v1/encode -> 202 (got ${encRes.statusCode})`)
    assert(['QUEUED', 'PROCESSING'].includes(encRes.json().status), 'encode status QUEUED/PROCESSING')

    // 4. poll to terminal
    let body: Record<string, any> | null = null
    const deadline = Date.now() + 180_000
    while (Date.now() < deadline) {
      const r = await api('GET', `/v1/jobs/${jobId}`, ACME.key)
      const j = r.json()
      if (j.status === 'SUCCEEDED') { body = j; break }
      if (j.status === 'FAILED') fail(`job FAILED: ${j.error}`)
      await sleep(1000)
    }
    if (!body) fail('timed out waiting for SUCCEEDED')
    ok('job reached SUCCEEDED (via polling)')

    // 5. structured managed result
    assert(body.manifest?.type === m.type, `manifest.type === ${m.type}`)
    assert(body.primaryPlayback?.kind === m.kind, `primaryPlayback.kind === ${m.kind}`)
    assert(String(body.primaryPlayback?.path).endsWith(m.primaryEnds), `primaryPlayback.path ends ${m.primaryEnds}`)
    assert(body.primaryPlayback.path.startsWith(tenantPrefix('outputs', jobId)), 'primaryPlayback under tenant/job prefix')
    assert(body.storage === 'managed-temporary', "storage === 'managed-temporary'")
    if (m.poster) assert(String(body.poster?.path).endsWith('/poster.webp'), 'poster labeled (poster.webp)')
    else assert(body.poster === undefined, 'no poster for non-video')

    const outputs = body.outputs as {
      path: string; bytes: number; url: string; urlExpiresAt: string; objectExpiresAt: string
    }[]
    assert(Array.isArray(outputs) && outputs.length > 0, `outputs is a non-empty inventory (${outputs.length})`)
    for (const o of outputs) {
      const complete = o.path && typeof o.bytes === 'number' && o.bytes > 0 && o.url && o.urlExpiresAt && o.objectExpiresAt
      if (!complete) fail(`output missing a field: ${JSON.stringify(o)}`)
      if (o.urlExpiresAt === o.objectExpiresAt) fail('urlExpiresAt equals objectExpiresAt (must differ)')
      // A presigned URL may never outlive the object it points at.
      if (Date.parse(o.urlExpiresAt) > Date.parse(o.objectExpiresAt)) fail(`urlExpiresAt after objectExpiresAt: ${o.path}`)
      if (!o.path.startsWith(tenantPrefix('outputs', jobId))) fail(`output escapes tenant prefix: ${o.path}`)
    }
    ok('every output has path/bytes/url/urlExpiresAt/objectExpiresAt, tenant-scoped, dual-expiry, url<=object')
    assert(!JSON.stringify(body).includes('"expiresAt"'), 'no ambiguous "expiresAt" anywhere in the response')

    const paths = outputs.map((o) => o.path)
    assert(paths.includes(body.primaryPlayback.path), 'primaryPlayback.path is in the inventory')
    if (m.type === 'video') {
      assert(paths.some((p) => p.endsWith('.ts')), 'HLS: segments (.ts) included')
      assert(paths.some((p) => p.endsWith('.m3u8') && p !== body!.primaryPlayback.path), 'HLS: variant playlist(s) included')
      assert(paths.includes(body.poster.path), 'HLS: poster included in the inventory')
    }

    // 6. caller defaulted + managed metadata persisted in Redis (also the no-callback proof)
    const persisted = await Job.fromId(encodeQueue, internalJobId({ account: ACME.account, product: ACME.product }, jobId))
    const data = persisted?.data as any
    assert(data?.caller === ACME.product, `caller defaulted to the credential product ('${ACME.product}')`)
    assert(data?.managedDestination === true, 'job stamped managedDestination')
    assert(data?.destination?.prefix === tenantPrefix('outputs', jobId), 'managed destination prefix is tenant/job scoped')
    assert(data?.callback === undefined, 'no callback on the job — no callback attempt possible (polling-first)')

    // 7. download EVERY output via its presigned URL
    let downloaded = 0
    for (const o of outputs) {
      const g = await fetch(o.url)
      if (!g.ok) fail(`presigned GET ${o.path} -> ${g.status}`)
      const buf = new Uint8Array(await g.arrayBuffer())
      if (buf.byteLength === 0) fail(`empty download for ${o.path}`)
      downloaded += buf.byteLength
      if (o.path === body.primaryPlayback.path && m.type === 'video') {
        const txt = Buffer.from(buf).toString('utf8')
        assert(txt.includes('#EXTM3U'), 'downloaded master playlist is a valid m3u8')
      }
    }
    ok(`downloaded all ${outputs.length} outputs (${downloaded} bytes total), HTTP 200 + non-empty`)

    // 8. re-poll proves URL refresh while path + object identity stay stable
    await sleep(1200) // let the presign X-Amz-Date advance a second so the signature differs
    const body2 = (await api('GET', `/v1/jobs/${jobId}`, ACME.key)).json()
    const out2: typeof outputs = body2.outputs
    const first = outputs[0]
    const again = out2.find((o) => o.path === first.path)!
    assert(again.url !== first.url, 're-poll mints a FRESH presigned url for the same object')
    assert(Date.parse(again.urlExpiresAt) >= Date.parse(first.urlExpiresAt), 're-poll urlExpiresAt advances')
    assert(again.objectExpiresAt === first.objectExpiresAt, 'objectExpiresAt (object identity) is stable across polls')

    // 9. cross-tenant isolation: rival cannot use the source, poll, or presign the outputs
    const rivalEnc = await api('POST', '/v1/encode', RIVAL.key, {
      jobId: `${jobId}-rival`,
      contentType: m.contentType,
      source: contract.source, // acme's uploaded scratch source
    })
    assert(rivalEnc.statusCode === 403, `rival encoding acme's source -> 403 (got ${rivalEnc.statusCode})`)
    const rivalPoll = await api('GET', `/v1/jobs/${jobId}`, RIVAL.key)
    assert(rivalPoll.statusCode === 404, `rival polling acme's job -> 404 (got ${rivalPoll.statusCode})`)
    assert(rivalPoll.json().outputs === undefined, 'rival gets no outputs (cannot list/presign)')

    // 10. durability: a FRESH process reloads from Redis and still returns the enriched result
    const probe = spawnSync(
      path.join('node_modules', '.bin', 'tsx'),
      ['scripts/e2e-managed-poll.ts', ACME.account, ACME.product, jobId],
      { env: process.env, encoding: 'utf8' }
    )
    if (probe.status !== 0) fail(`durability probe exit ${probe.status}: ${probe.stderr}`)
    const probed = JSON.parse(probe.stdout) as { ok: boolean; body?: any }
    assert(probed.ok === true, 'fresh-process poll returns ok')
    assert(probed.body?.primaryPlayback?.path === body.primaryPlayback.path, 'fresh process: same primaryPlayback (manifest durable in Redis)')
    assert(Array.isArray(probed.body?.outputs) && probed.body.outputs.length === outputs.length, 'fresh process: full outputs inventory re-enriched')

    // 11. DELETE the BullMQ job entirely, then poll — the durable managed snapshot still
    // serves the terminal result (polling no longer depends on BullMQ's completed-set retention).
    await persisted!.remove()
    const goneJob = await Job.fromId(encodeQueue, internalJobId({ account: ACME.account, product: ACME.product }, jobId))
    assert(!goneJob, 'BullMQ job is gone (removed from Redis)')
    const afterDelete = await api('GET', `/v1/jobs/${jobId}`, ACME.key)
    assert(afterDelete.statusCode === 200, `poll after BullMQ job removed -> 200 (got ${afterDelete.statusCode})`)
    const ad = afterDelete.json()
    assert(ad.status === 'SUCCEEDED', 'snapshot serves SUCCEEDED after the BullMQ job is gone')
    assert(ad.primaryPlayback?.path === body.primaryPlayback.path, 'same primaryPlayback from the snapshot after job deletion')
    assert(Array.isArray(ad.outputs) && ad.outputs.length === outputs.length, 'full outputs inventory from the snapshot after job deletion')
    assert(ad.outputs.every((o: any) => o.objectExpiresAt === outputs[0].objectExpiresAt), 'objectExpiresAt (authoritative managedExpiresAt) is unchanged after job deletion')

    // 12. Atomic reservation: the BullMQ job is gone (removed above) but the reservation +
    // snapshot are still live. An IDENTICAL re-POST is an idempotent retry (returns the existing
    // terminal status, no re-encode); a DIFFERENT request under the same jobId is a conflict → 409
    // with the stable machine code.
    const idem = await api('POST', '/v1/encode', ACME.key, { jobId, contentType: m.contentType, source: contract.source })
    assert([200, 202].includes(idem.statusCode), `idempotent re-POST of the same request -> 200/202 (got ${idem.statusCode})`)
    assert(idem.json().status === 'SUCCEEDED', 'idempotent re-POST reports the existing SUCCEEDED status (no re-encode)')
    const conflict = await api('POST', '/v1/encode', ACME.key, {
      jobId,
      contentType: m.contentType,
      source: { bucket: 'scratch', key: `uploads/${ACME.account}/${ACME.product}/reuse-${process.pid}` }, // different request
    })
    assert(conflict.statusCode === 409, `a DIFFERENT request reusing a reserved jobId -> 409 (got ${conflict.statusCode})`)
    assert(conflict.json().code === 'managed_job_id_in_use', 'the 409 body carries code=managed_job_id_in_use')

    // A re-POST that SPELLS OUT the default outputs an earlier one omitted is
    // semantically identical, so it must stay an idempotent match (200/202), never a 409. (image only —
    // its defaults are static webp/1080; video renditions are source-selected at encode time.)
    if (m.type === 'image') {
      const canon = await api('POST', '/v1/encode', ACME.key, {
        jobId,
        contentType: m.contentType,
        source: contract.source,
        outputs: { image: { format: 'webp', maxWidth: 1080 } },
      })
      assert([200, 202].includes(canon.statusCode), `re-POST spelling out default outputs -> 200/202, not 409 (got ${canon.statusCode})`)
      assert(canon.json().code !== 'managed_job_id_in_use', 'canonical-default re-POST is NOT a conflict')
    }

    // 13. Delete a REQUIRED artifact, then poll — the result must fail closed (410), not
    // return a manifest pointing at an absent file. (Video only: a referenced HLS segment.)
    if (m.type === 'video') {
      const seg = outputs.find((o) => o.path.endsWith('.ts'))!
      await s3.send(new DeleteObjectCommand({ Bucket: process.env.SCRATCH_BUCKET!, Key: seg.path }))
      const incomplete = await api('GET', `/v1/jobs/${jobId}`, ACME.key)
      assert(incomplete.statusCode === 410, `poll after deleting a required segment -> 410 (got ${incomplete.statusCode})`)
      assert(incomplete.json().outputs === undefined, 'no outputs returned for an incomplete managed result')
    }
  }

  // A managed scratch upload used as SOURCE with an explicit EXTERNAL (non-scratch)
  // destination — readiness must still run (the worker needs scratch GET), and the job is NOT managed
  // (no snapshot; polled from BullMQ). Proves the scratch-source hybrid path end to end.
  console.log('\n[finding-5] scratch source -> explicit external destination')
  const hyUp = await api('POST', '/v1/uploads', ACME.key, { contentType: 'image/png' })
  assert(hyUp.statusCode === 201, `hybrid upload -> 201 (got ${hyUp.statusCode})`)
  const hyContract = hyUp.json() as { source: { bucket: string; key: string }; upload: { url: string; method: string; headers: Record<string, string> } }
  const hyFile = path.join(dir, 'hybrid.png')
  MEDIA[0].gen(hyFile)
  const hyPut = await fetch(hyContract.upload.url, { method: hyContract.upload.method, headers: hyContract.upload.headers, body: readFileSync(hyFile) })
  assert(hyPut.ok, `hybrid presigned PUT -> ${hyPut.status}`)
  const hyJob = `e2e-hybrid-${process.pid}`
  const hyEnc = await api('POST', '/v1/encode', ACME.key, {
    jobId: hyJob,
    contentType: 'image/png',
    source: hyContract.source, // scratch source
    destination: { bucket: 'public', prefix: `hybrid/${process.pid}` }, // explicit external destination
  })
  assert(hyEnc.statusCode === 202, `scratch-source + external-dest encode -> 202 (got ${hyEnc.statusCode})`)
  let hyBody: any = null
  const hyDeadline = Date.now() + 60_000
  while (Date.now() < hyDeadline) {
    const r = (await api('GET', `/v1/jobs/${hyJob}`, ACME.key)).json()
    if (r.status === 'SUCCEEDED') { hyBody = r; break }
    if (r.status === 'FAILED') fail(`hybrid job FAILED: ${r.error}`)
    await sleep(1000)
  }
  if (!hyBody) fail('hybrid job timed out')
  assert(hyBody.manifest?.type === 'image', 'hybrid: encoded from a scratch source to an external bucket')
  assert(hyBody.outputs === undefined && hyBody.storage === undefined, 'hybrid job is NOT managed (external destination → no managed outputs)')

  // A hybrid encode naming an OWNED scratch source that DOES NOT EXIST fails
  // readiness with a deliberate 404 source_not_found (the source HEAD proves availability without
  // ListBucket), never a retryable 503 for a permanently-absent object.
  const missingSrc = await api('POST', '/v1/encode', ACME.key, {
    jobId: `e2e-missing-src-${process.pid}`,
    contentType: 'image/png',
    source: { bucket: 'scratch', key: `uploads/${ACME.account}/${ACME.product}/does-not-exist-${process.pid}` },
    destination: { bucket: 'public', prefix: `hybrid-missing/${process.pid}` },
  })
  assert(missingSrc.statusCode === 404, `hybrid encode of a missing owned source -> 404 (got ${missingSrc.statusCode})`)
  assert(missingSrc.json().code === 'source_not_found', 'the 404 body carries code=source_not_found')

  // This host server runs with NO callback secret (see DEFAULTS), so the
  // polling-only encodes above all succeeded — but a callback-bearing encode must be refused up
  // front (deliberate 503) and NOT enqueued.
  console.log('\n[finding-3] callback-bearing enqueue without a signing secret')
  const cbJob = `e2e-cb-${process.pid}`
  const cbRes = await api('POST', '/v1/encode', ACME.key, {
    jobId: cbJob,
    contentType: 'image/png',
    source: { bucket: 'scratch', key: `uploads/${ACME.account}/${ACME.product}/nope` },
    callback: { url: 'https://example.com/hook' },
  })
  assert(cbRes.statusCode === 503, `callback + no secret → deliberate 503 (got ${cbRes.statusCode})`)
  const cbMissing = await api('GET', `/v1/jobs/${cbJob}`, ACME.key)
  assert(cbMissing.statusCode === 404, 'no job was enqueued for the refused callback-bearing encode')

  rmSync(dir, { recursive: true, force: true })
  const { closeSnapshotConnection } = await import('../src/snapshot')
  const { closeReservationConnection } = await import('../src/reservation')
  await closeSnapshotConnection()
  await closeReservationConnection()
  await encodeQueue.close()
  s3.destroy()
  keyServer.close()
  if (failures > 0) fail(`${failures} assertion(s) failed`)
  console.log('\nE2E-MANAGED PASS — image, audio, video')
  process.exit(0)
}

main().catch((err) => {
  console.error('\nE2E-MANAGED FAIL:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
