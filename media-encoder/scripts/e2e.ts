/**
 * End-to-end smoke of the full async path against docker-compose (Redis + MinIO):
 * seed a source object -> enqueue -> in-process worker runs ffmpeg -> writes HLS to the
 * destination bucket -> fires a signed callback. Asserts the callback manifest and that
 * the playlist is anonymously readable from the destination bucket.
 *
 * Run with the local env wired up (host-worker mode):
 *   docker compose up -d
 *   REDIS_URL=redis://127.0.0.1:6380 \
 *   S3_ENDPOINT=http://localhost:9100 S3_REGION=us-east-1 \
 *   S3_ACCESS_KEY=minioadmin S3_SECRET_KEY=minioadmin S3_FORCE_PATH_STYLE=true \
 *   MEDIA_ENCODING_CALLBACK_SECRET=dev-callback-secret CALLBACK_ALLOW_PRIVATE_NETWORK=true \
 *   npx tsx scripts/e2e.ts
 *
 * Image-true mode — drive the ACTUAL Dockerfile runtime image instead of an in-process
 * host worker (used to verify a Node/ffmpeg base-image bump against the shipped binary):
 *   docker compose --profile image-test up -d --build
 *   ... same env as above, plus:
 *   E2E_EXTERNAL_WORKER=1 E2E_CALLBACK_HOST=host.docker.internal npx tsx scripts/e2e.ts
 */

import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

import { verifySignature, SIGNATURE_HEADER } from '../src/callback'
import type { CallbackPayload } from '../src/contract'
import { enqueueEncode, encodeQueue } from '../src/queue'
import { uploadFile } from '../src/storage'
import { startWorker } from '../src/worker'

const CALLBACK_PORT = 8799
// Image-true mode: skip the in-process worker (a containerized one drains the queue) and
// address the callback listener by a host the container can reach (host.docker.internal).
// Defaults preserve the original host-worker behaviour exactly.
const EXTERNAL_WORKER = process.env.E2E_EXTERNAL_WORKER === '1'
const CALLBACK_HOST = process.env.E2E_CALLBACK_HOST ?? 'localhost'
// Unique per run: jobId is the BullMQ id and completed jobs are retained ~24h, so a fixed
// id would return the old completed job on a rerun and never enqueue/callback.
const JOB_ID = `e2e-${process.pid}-${Math.floor(process.hrtime()[1])}`

function fail(msg: string): never {
  console.error('E2E FAIL:', msg)
  process.exit(1)
}

async function main() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'menc-e2e-'))
  const mp4 = path.join(dir, 'source.mp4')
  execFileSync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=15',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', mp4,
  ], { stdio: 'ignore' })

  // Seed the source object into the "uploads" bucket.
  await uploadFile('uploads', `${JOB_ID}.mp4`, mp4, 'video/mp4')

  // Callback receiver: verify the signature and resolve with the payload.
  const received = new Promise<CallbackPayload>((resolve) => {
    const server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8')
        const sig = req.headers[SIGNATURE_HEADER.toLowerCase()] as string | undefined
        if (!verifySignature(body, sig)) fail('callback signature invalid')
        res.writeHead(200).end()
        server.close()
        resolve(JSON.parse(body) as CallbackPayload)
      })
    })
    server.listen(CALLBACK_PORT)
  })

  const worker = EXTERNAL_WORKER ? null : startWorker()

  // Attribution mirrors what the server stamps for a key-authed caller (identity.product ===
  // body caller), so the smoke exercises the namespaced queue id end to end through the worker.
  await enqueueEncode(
    {
      jobId: JOB_ID,
      caller: 'e2e',
      contentType: 'video/mp4',
      source: { bucket: 'uploads', key: `${JOB_ID}.mp4` },
      destination: { bucket: 'public', prefix: JOB_ID },
      outputs: { video: { format: 'hls', renditions: ['240p'], poster: true } },
      callback: { url: `http://${CALLBACK_HOST}:${CALLBACK_PORT}/cb` },
    },
    { account: 'majr', product: 'e2e' }
  )

  const timeout = setTimeout(() => fail('timed out waiting for callback'), 120_000)
  const payload = await received
  clearTimeout(timeout)

  // Assert the callback manifest.
  if (payload.status !== 'SUCCEEDED') fail(`status ${payload.status}: ${payload.error}`)
  if (payload.manifest?.type !== 'video') fail('manifest type not video')
  const primaryPath = payload.manifest.primary.path
  if (primaryPath !== `${JOB_ID}/playlist.m3u8`) fail(`primary path ${primaryPath}`)
  if (!payload.manifest.poster?.path) fail('no poster in manifest')

  // Assert the playlist is readable from the destination bucket (anon download).
  // Built from the LOCAL constants, not from `primaryPath` — line 104 has already proved the two
  // are byte-identical, so this is behaviour-preserving, and it keeps a callback-body value out of
  // a fetch URL entirely (CodeQL js/request-forgery, which does not model that equality as a
  // sanitizer). Assert with the interpolation, fetch with the constant.
  const url = `${process.env.S3_ENDPOINT}/public/${JOB_ID}/playlist.m3u8`
  const res = await fetch(url)
  if (!res.ok) fail(`playlist not readable at ${url} (HTTP ${res.status})`)
  const text = await res.text()
  if (!text.includes('#EXT-X-STREAM-INF')) fail('playlist missing stream info')

  console.log('E2E PASS:', JSON.stringify(payload.manifest, null, 2))

  if (worker) await worker.close()
  await encodeQueue.close()
  rmSync(dir, { recursive: true, force: true })
  process.exit(0)
}

main().catch((err) => fail(err instanceof Error ? err.stack ?? err.message : String(err)))
