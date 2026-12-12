/**
 * POST /v1/uploads building blocks (managed storage): the managed-upload CONTRACT shape (the scratch
 * seam) and AUTH PARITY — both /v1/uploads and /v1/encode resolve callers through the one shared
 * ladder (operations.resolveRequestCaller), so their 401/503 verdicts are identical. Storage (S3)
 * and the queue (Redis) are mocked.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const presignPut = vi.hoisted(() =>
  vi.fn(async () => ({ url: 'https://signed/put?sig=1', headers: { 'Content-Type': 'image/jpeg' } }))
)
vi.mock('../src/storage', () => ({ presignPut, listAndPresignOutputs: vi.fn() }))
vi.mock('../src/queue', () => ({ encodeQueue: {}, enqueueEncode: vi.fn() }))
vi.mock('bullmq', () => ({ Job: { fromId: vi.fn() }, Queue: class {}, Worker: class {} }))

async function load(env: Record<string, string> = {}) {
  vi.resetModules()
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return { scratch: await import('../src/scratch'), operations: await import('../src/operations') }
}

const acme = { account: 'acme', product: 'acme' }

beforeEach(() => presignPut.mockClear())
afterEach(() => vi.unstubAllEnvs())

describe('managed upload contract (scratch seam)', () => {
  it('mints a contract: tenant-namespaced key, PUT method, urlExpiresAt, contentType echo, note', async () => {
    const { scratch } = await load({ SCRATCH_BUCKET: 'scratch', UPLOAD_PRESIGN_TTL_SECONDS: '900' })
    const before = Date.now()
    const c = await scratch.createUploadContract(acme, { contentType: 'image/jpeg' })

    expect(c.source.bucket).toBe('scratch')
    expect(c.source.key).toMatch(/^uploads\/acme\/acme\/.+/)
    expect(c.upload.method).toBe('PUT')
    expect(c.upload.url).toBe('https://signed/put?sig=1')
    expect(c.upload.headers).toEqual({ 'Content-Type': 'image/jpeg' })
    // urlExpiresAt ~ now + 900s (bounds, not exact — Date.now advances between calls).
    const ms = Date.parse(c.upload.urlExpiresAt)
    expect(ms).toBeGreaterThanOrEqual(before + 900_000 - 1000)
    expect(ms).toBeLessThanOrEqual(Date.now() + 900_000 + 1000)
    expect(c.note).toContain('PUT your file bytes')
    // The same key is signed, with the contentType + configured TTL.
    expect(presignPut).toHaveBeenCalledWith('scratch', c.source.key, {
      contentType: 'image/jpeg',
      ttlSeconds: 900,
    })
  })

  it('gives every call a distinct high-entropy uploadId', async () => {
    const { scratch } = await load({ SCRATCH_BUCKET: 'scratch' })
    const a = await scratch.createUploadContract(acme, {})
    const b = await scratch.createUploadContract(acme, {})
    expect(a.uploadId).not.toBe(b.uploadId)
    expect(a.uploadId.length).toBeGreaterThanOrEqual(20)
  })
})

describe('auth parity — the one ladder both /v1/uploads and /v1/encode call', () => {
  it('503 unconfigured when key auth is not configured', async () => {
    const { operations } = await load({ KEY_MAP_URL: '', KEY_MAP_TOKEN: '' })
    expect(await operations.resolveRequestCaller('Bearer whatever')).toEqual({ kind: 'unconfigured' })
  })

  it('401 unauthorized when key auth IS configured but the bearer is missing', async () => {
    const { operations } = await load({
      KEY_MAP_URL: 'https://keymap.example/v1/keys/map',
      KEY_MAP_TOKEN: 'km-secret',
    })
    expect(await operations.resolveRequestCaller(undefined)).toEqual({ kind: 'unauthorized' })
  })
})
