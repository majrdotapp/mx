/**
 * Failure-path smoke: a job whose source object doesn't exist must produce exactly ONE
 * FAILED callback — after BullMQ exhausts retries, not one per attempt. Validates the
 * worker's terminal-failure detection (version-sensitive attemptsMade logic).
 *
 *   docker compose up -d
 *   REDIS_URL=redis://127.0.0.1:6380 S3_ENDPOINT=http://localhost:9100 S3_REGION=us-east-1 \
 *   S3_ACCESS_KEY=minioadmin S3_SECRET_KEY=minioadmin S3_FORCE_PATH_STYLE=true \
 *   MEDIA_ENCODING_CALLBACK_SECRET=dev-callback-secret CALLBACK_ALLOW_PRIVATE_NETWORK=true \
 *   npx tsx scripts/e2e-fail.ts
 */

import { createServer } from 'node:http'

import { verifySignature, SIGNATURE_HEADER } from '../src/callback'
import type { CallbackPayload } from '../src/contract'
import { encodeQueue } from '../src/queue'
import { startWorker } from '../src/worker'

const PORT = 8798
// Image-true mode (see scripts/e2e.ts): a containerized worker drains the queue and reaches
// the callback listener via E2E_CALLBACK_HOST. Defaults preserve host-worker behaviour.
const EXTERNAL_WORKER = process.env.E2E_EXTERNAL_WORKER === '1'
const CALLBACK_HOST = process.env.E2E_CALLBACK_HOST ?? 'localhost'
const JOB = `e2e-fail-${process.pid}-${Math.floor(process.hrtime()[1])}`

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

async function main() {
  const calls: CallbackPayload[] = []
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      const sig = req.headers[SIGNATURE_HEADER.toLowerCase()] as string | undefined
      if (verifySignature(body, sig)) calls.push(JSON.parse(body))
      res.writeHead(200).end()
    })
  })
  server.listen(PORT)

  const worker = EXTERNAL_WORKER ? null : startWorker()

  await encodeQueue.add(
    'encode',
    {
      jobId: JOB,
      caller: 'e2e',
      contentType: 'video/mp4',
      source: { bucket: 'uploads', key: 'does-not-exist.mp4' },
      destination: { bucket: 'public', prefix: JOB },
      callback: { url: `http://${CALLBACK_HOST}:${PORT}/cb` },
    },
    { jobId: JOB, attempts: 2, backoff: { type: 'fixed', delay: 300 } }
  )

  // 2 attempts × 300ms backoff + encode/network overhead; wait well past it, then
  // wait a bit more to catch any (wrong) duplicate callback.
  await sleep(8000)

  let ok = true
  if (calls.length !== 1) {
    console.error(`FAIL: expected exactly 1 callback, got ${calls.length}`)
    ok = false
  }
  if (calls[0]?.status !== 'FAILED') {
    console.error(`FAIL: expected FAILED, got ${calls[0]?.status}`)
    ok = false
  }
  console.log(
    ok
      ? `FAIL-PATH PASS: exactly one FAILED callback (error: ${calls[0].error})`
      : `FAIL-PATH FAIL: ${JSON.stringify(calls)}`
  )

  if (worker) await worker.close()
  await encodeQueue.close()
  server.close()
  process.exit(ok ? 0 : 1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
