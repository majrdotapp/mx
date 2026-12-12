/**
 * Storage-profile resolution: destination from S3_*, source from SOURCE_S3_*, with a
 * per-field fallback to the destination so a single-backend caller needs no SOURCE_S3_*.
 * config.ts reads env once at import, so each case loads it fresh under a controlled env.
 */

import { describe, it, expect, afterEach, vi } from 'vitest'

const S3_KEYS = [
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_ACCESS_KEY',
  'S3_SECRET_KEY',
  'S3_FORCE_PATH_STYLE',
  'SOURCE_S3_ENDPOINT',
  'SOURCE_S3_REGION',
  'SOURCE_S3_ACCESS_KEY',
  'SOURCE_S3_SECRET_KEY',
  'SOURCE_S3_FORCE_PATH_STYLE',
]

async function loadConfig(env: Record<string, string>) {
  vi.resetModules()
  // Clear any ambient S3_*/SOURCE_S3_* (config treats '' as unset), then apply the case.
  for (const k of S3_KEYS) vi.stubEnv(k, '')
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return (await import('../src/config')).config
}

afterEach(() => vi.unstubAllEnvs())

describe('config S3 source/destination profiles', () => {
  it('reads destination from S3_* and source from SOURCE_S3_*', async () => {
    const config = await loadConfig({
      S3_ENDPOINT: 'https://s3.us-west-2.amazonaws.com',
      S3_REGION: 'us-west-2',
      S3_ACCESS_KEY: 'destkey',
      S3_SECRET_KEY: 'destsecret',
      S3_FORCE_PATH_STYLE: 'true',
      SOURCE_S3_ENDPOINT: 'http://minio.internal:9000',
      SOURCE_S3_REGION: 'us-east-1',
      SOURCE_S3_ACCESS_KEY: 'srckey',
      SOURCE_S3_SECRET_KEY: 'srcsecret',
      SOURCE_S3_FORCE_PATH_STYLE: 'true',
    })

    expect(config.s3Destination).toMatchObject({
      endpoint: 'https://s3.us-west-2.amazonaws.com',
      region: 'us-west-2',
      accessKeyId: 'destkey',
      secretAccessKey: 'destsecret',
      forcePathStyle: true,
    })
    expect(config.s3Source).toMatchObject({
      endpoint: 'http://minio.internal:9000',
      region: 'us-east-1',
      accessKeyId: 'srckey',
      secretAccessKey: 'srcsecret',
      forcePathStyle: true,
    })
  })

  it('falls source back to the destination profile when no SOURCE_S3_* is set', async () => {
    const config = await loadConfig({
      S3_ENDPOINT: 'http://localhost:9100',
      S3_REGION: 'us-east-1',
      S3_ACCESS_KEY: 'shared',
      S3_SECRET_KEY: 'sharedsecret',
      S3_FORCE_PATH_STYLE: 'true',
    })

    // Single-backend deployment: one client addressed twice.
    expect(config.s3Source).toEqual(config.s3Destination)
  })

  it('falls back per field: an explicit SOURCE_S3_ENDPOINT still inherits destination creds', async () => {
    const config = await loadConfig({
      S3_ENDPOINT: 'https://s3.us-west-2.amazonaws.com',
      S3_ACCESS_KEY: 'shared',
      S3_SECRET_KEY: 'sharedsecret',
      SOURCE_S3_ENDPOINT: 'http://minio.internal:9000',
    })

    expect(config.s3Source.endpoint).toBe('http://minio.internal:9000')
    expect(config.s3Source.accessKeyId).toBe('shared')
    expect(config.s3Source.secretAccessKey).toBe('sharedsecret')
  })
})

describe('config bucket allowlist parsing', () => {
  it('parses comma-separated ALLOWED_*_BUCKETS, trimming and dropping empties', async () => {
    const config = await loadConfig({
      ALLOWED_SOURCE_BUCKETS: 'a, b ,,c',
      ALLOWED_DESTINATION_BUCKETS: ' r ',
    })
    expect(config.bucketAllowlist.source).toEqual(['a', 'b', 'c'])
    expect(config.bucketAllowlist.destination).toEqual(['r'])
  })
  it('defaults to empty (unrestricted) when unset', async () => {
    const config = await loadConfig({
      ALLOWED_SOURCE_BUCKETS: '',
      ALLOWED_DESTINATION_BUCKETS: '',
    })
    expect(config.bucketAllowlist.source).toEqual([])
    expect(config.bucketAllowlist.destination).toEqual([])
  })
})

describe('config scratch TTL validation', () => {
  it('defaults are valid; objectExpiresAt + retention share objectTtlSeconds (3 days)', async () => {
    const config = await loadConfig({})
    expect(config.scratch.objectTtlSeconds).toBe(3 * 24 * 60 * 60)
    expect(config.scratch.uploadPresignTtlSeconds).toBe(900)
    expect(config.scratch.outputPresignTtlSeconds).toBe(3600)
    expect(config.scratch.ttlConfigValid).toBe(true)
  })

  it('accepts an in-range SCRATCH_OBJECT_TTL_SECONDS', async () => {
    const config = await loadConfig({ SCRATCH_OBJECT_TTL_SECONDS: String(5 * 24 * 60 * 60) })
    expect(config.scratch.objectTtlSeconds).toBe(5 * 24 * 60 * 60)
    expect(config.scratch.ttlConfigValid).toBe(true)
  })

  it('flags an out-of-range object TTL invalid and keeps a SAFE fallback value', async () => {
    const low = await loadConfig({ SCRATCH_OBJECT_TTL_SECONDS: '5' }) // below the 1h floor
    expect(low.scratch.ttlConfigValid).toBe(false)
    expect(low.scratch.objectTtlSeconds).toBe(3 * 24 * 60 * 60) // never the unsafe 5s
    const high = await loadConfig({ SCRATCH_OBJECT_TTL_SECONDS: String(60 * 24 * 60 * 60) }) // > 30d
    expect(high.scratch.ttlConfigValid).toBe(false)
    expect(high.scratch.objectTtlSeconds).toBe(3 * 24 * 60 * 60)
  })

  it('flags an over-limit presign TTL invalid (S3 7-day cap) and keeps a safe value', async () => {
    const config = await loadConfig({ OUTPUT_PRESIGN_TTL_SECONDS: String(8 * 24 * 60 * 60) })
    expect(config.scratch.ttlConfigValid).toBe(false)
    expect(config.scratch.outputPresignTtlSeconds).toBe(3600)
  })

  it('flags a non-numeric TTL invalid', async () => {
    const config = await loadConfig({ UPLOAD_PRESIGN_TTL_SECONDS: 'soon' })
    expect(config.scratch.ttlConfigValid).toBe(false)
    expect(config.scratch.uploadPresignTtlSeconds).toBe(900)
  })
})

describe('config identity retry-timing validation', () => {
  it('rejects a zero cold retry cooldown at load (would arm a tight refetch loop)', async () => {
    await expect(loadConfig({ IDENTITY_CACHE_COLD_RETRY_COOLDOWN_MS: '0' })).rejects.toThrow(
      /IDENTITY_CACHE_COLD_RETRY_COOLDOWN_MS/
    )
  })

  it('rejects a negative cold retry cooldown at load', async () => {
    await expect(loadConfig({ IDENTITY_CACHE_COLD_RETRY_COOLDOWN_MS: '-100' })).rejects.toThrow(
      /IDENTITY_CACHE_COLD_RETRY_COOLDOWN_MS/
    )
  })

  it('keeps the production defaults', async () => {
    const config = await loadConfig({})
    expect(config.identity.coldRetryCooldownMs).toBe(1_000)
    expect(config.identity.retryCooldownMs).toBe(10_000) // pre-existing outage cooldown untouched
  })

  it('boots fine with a stale IDENTITY_CACHE_WARM_BUDGET_MS still set in the environment', async () => {
    // The knob was deleted, not renamed: config reads named vars off process.env, so a leftover
    // value (an unremoved Fly secret, an old .env) is inert rather than a boot failure.
    const config = await loadConfig({ IDENTITY_CACHE_WARM_BUDGET_MS: '8000' })
    expect(config.identity).not.toHaveProperty('warmBudgetMs')
  })

  it('falls a non-numeric cold cooldown back to the valid default (intEnv discipline)', async () => {
    const config = await loadConfig({ IDENTITY_CACHE_COLD_RETRY_COOLDOWN_MS: 'soon' })
    expect(config.identity.coldRetryCooldownMs).toBe(1_000)
  })
})

describe('config callback.maxAttempts clamp', () => {
  it('clamps 0 up to 1 so the delivery loop always runs at least once', async () => {
    const config = await loadConfig({ CALLBACK_MAX_ATTEMPTS: '0' })
    expect(config.callback.maxAttempts).toBe(1)
  })
  it('uses the default of 5 when unset', async () => {
    const config = await loadConfig({ CALLBACK_MAX_ATTEMPTS: '' })
    expect(config.callback.maxAttempts).toBe(5)
  })
  it('passes a valid value through unchanged', async () => {
    const config = await loadConfig({ CALLBACK_MAX_ATTEMPTS: '3' })
    expect(config.callback.maxAttempts).toBe(3)
  })
})

describe('scale-to-zero knobs — misconfiguration must not break the mechanism', () => {
  const KEYS = ['FLY_API_TIMEOUT_MS', 'FLY_WAKE_RECONCILE_MS', 'WORKER_IDLE_POLL_MS'] as const
  const SAVED = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]))
  afterEach(() => {
    for (const [k, v] of Object.entries(SAVED)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  })

  async function reload(env: Record<string, string>) {
    Object.assign(process.env, env)
    vi.resetModules()
    return (await import('../src/config')).config
  }

  it('floors a nonpositive Fly API timeout', async () => {
    // At ~1ms every list/start/stop aborts before Fly can answer, so a sleeping worker could
    // never be woken and accepted jobs would sit queued.
    expect((await reload({ FLY_API_TIMEOUT_MS: '0' })).fly.timeoutMs).toBeGreaterThanOrEqual(500)
    expect((await reload({ FLY_API_TIMEOUT_MS: '-5' })).fly.timeoutMs).toBeGreaterThanOrEqual(500)
  })

  it('honors 0 as DISABLING the reconciler, as documented', async () => {
    expect((await reload({ FLY_WAKE_RECONCILE_MS: '0' })).fly.reconcileMs).toBe(0)
  })

  it('still floors a positive but too-small reconcile interval', async () => {
    expect((await reload({ FLY_WAKE_RECONCILE_MS: '10' })).fly.reconcileMs).toBe(5_000)
  })

  it('floors a nonpositive idle poll interval so it cannot spin against Redis', async () => {
    expect((await reload({ WORKER_IDLE_POLL_MS: '0' })).worker.idlePollMs).toBeGreaterThanOrEqual(1_000)
  })
})
