/**
 * App-layer bucket allowlist — the interim complement to least-privilege S3 IAM. Empty
 * allowlist = unrestricted (single-tenant/dev default); a configured allowlist refuses any
 * bucket not listed. config is read at import, so each case loads it fresh under a stub env.
 */

import { describe, it, expect, afterEach, vi } from 'vitest'

async function loadBuckets(env: Record<string, string> = {}) {
  vi.resetModules()
  vi.stubEnv('ALLOWED_SOURCE_BUCKETS', '')
  vi.stubEnv('ALLOWED_DESTINATION_BUCKETS', '')
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  return import('../src/buckets')
}

afterEach(() => vi.unstubAllEnvs())

describe('isBucketAllowed', () => {
  it('allows anything when the allowlist is empty (unrestricted)', async () => {
    const { isBucketAllowed } = await loadBuckets()
    expect(isBucketAllowed('whatever', [])).toBe(true)
  })
  it('requires membership when the allowlist is non-empty', async () => {
    const { isBucketAllowed } = await loadBuckets()
    expect(isBucketAllowed('a', ['a', 'b'])).toBe(true)
    expect(isBucketAllowed('c', ['a', 'b'])).toBe(false)
  })
})

describe('source/destination allowlist enforcement', () => {
  it('is unrestricted by default — asserts pass for any bucket', async () => {
    const { assertSourceBucketAllowed, assertDestinationBucketAllowed } = await loadBuckets()
    expect(() => assertSourceBucketAllowed('anything')).not.toThrow()
    expect(() => assertDestinationBucketAllowed('anything')).not.toThrow()
  })

  it('enforces a configured source allowlist', async () => {
    const {
      assertSourceBucketAllowed,
      isSourceBucketAllowed,
      BucketNotAllowedError,
    } = await loadBuckets({ ALLOWED_SOURCE_BUCKETS: 'majr-uploads, majr-uploads-2' })
    expect(isSourceBucketAllowed('majr-uploads')).toBe(true)
    expect(isSourceBucketAllowed('majr-uploads-2')).toBe(true)
    expect(isSourceBucketAllowed('victim-bucket')).toBe(false)
    expect(() => assertSourceBucketAllowed('victim-bucket')).toThrow(BucketNotAllowedError)
    expect(() => assertSourceBucketAllowed('majr-uploads')).not.toThrow()
  })

  it('enforces the destination allowlist independently of the source one', async () => {
    const { isDestinationBucketAllowed, isSourceBucketAllowed } = await loadBuckets({
      ALLOWED_DESTINATION_BUCKETS: 'majr-renditions',
    })
    expect(isDestinationBucketAllowed('majr-renditions')).toBe(true)
    expect(isDestinationBucketAllowed('majr-uploads')).toBe(false)
    // Only destination is configured → source stays unrestricted.
    expect(isSourceBucketAllowed('anything')).toBe(true)
  })
})
