/**
 * PostHog wiring: disabled + no-op without POSTHOG_API_KEY (the default), enabled and
 * forwarding with one. posthog-node is mocked so nothing leaves the process; config reads env
 * at import, so each case loads the module fresh under a controlled env. Mirrors
 * tests/sentry.test.ts — the two optional-telemetry modules keep the same shape.
 */

import { describe, it, expect, afterEach, vi } from 'vitest'

const captureMock = vi.fn()
const shutdownMock = vi.fn().mockResolvedValue(undefined)

vi.mock('posthog-node', () => ({
  PostHog: vi.fn(() => ({ capture: captureMock, shutdown: shutdownMock })),
}))

const POSTHOG_KEYS = ['POSTHOG_API_KEY', 'POSTHOG_HOST']

async function loadPosthog(env: Record<string, string>) {
  vi.resetModules()
  for (const k of POSTHOG_KEYS) vi.stubEnv(k, '')
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  const posthogNode = await import('posthog-node')
  const mod = await import('../src/posthog')
  return { posthogNode, mod }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('posthog', () => {
  it('is disabled and a silent no-op without POSTHOG_API_KEY', async () => {
    const { posthogNode, mod } = await loadPosthog({})
    mod.initPosthog('web')

    expect(mod.__isPosthogEnabled()).toBe(false)
    expect(posthogNode.PostHog).not.toHaveBeenCalled()
    expect(() => mod.captureUsage('encode_enqueued', 'majr', { via: 'http' })).not.toThrow()
    expect(captureMock).not.toHaveBeenCalled()
    await expect(mod.shutdownPosthog()).resolves.toBeUndefined()
  })

  it('initializes with the key + host and posts each event immediately (flushAt 1)', async () => {
    const { posthogNode, mod } = await loadPosthog({
      POSTHOG_API_KEY: 'phc_test',
      POSTHOG_HOST: 'https://posthog.test',
    })
    mod.initPosthog('worker')

    expect(mod.__isPosthogEnabled()).toBe(true)
    expect(posthogNode.PostHog).toHaveBeenCalledWith('phc_test', {
      host: 'https://posthog.test',
      flushAt: 1, // both processes can stop at any moment — never wait on a batch size
    })
  })

  it('stamps service + process on every event and keeps the given properties', async () => {
    const { mod } = await loadPosthog({ POSTHOG_API_KEY: 'phc_test' })
    mod.initPosthog('worker')
    mod.captureUsage('job_succeeded', 'majr', {
      mediaType: 'video',
      encodeMs: 1234,
      attempts: 1,
      renditions: 3,
    })

    expect(captureMock).toHaveBeenCalledTimes(1)
    const call = captureMock.mock.calls[0][0]
    expect(call.distinctId).toBe('majr') // the metering caller, never a person
    expect(call.event).toBe('job_succeeded')
    expect(call.properties).toEqual({
      service: 'media-encoding',
      process: 'worker',
      mediaType: 'video',
      encodeMs: 1234,
      attempts: 1,
      renditions: 3,
    })
  })

  it('never throws when the client capture fails, and logs instead', async () => {
    const { mod } = await loadPosthog({ POSTHOG_API_KEY: 'phc_test' })
    mod.initPosthog('web')
    captureMock.mockImplementationOnce(() => {
      throw new Error('sink down')
    })
    expect(() => mod.captureUsage('encode_enqueued', 'majr')).not.toThrow()
  })

  it('shutdown flushes via client.shutdown and disables further capture', async () => {
    const { mod } = await loadPosthog({ POSTHOG_API_KEY: 'phc_test' })
    mod.initPosthog('web')
    await mod.shutdownPosthog()
    expect(shutdownMock).toHaveBeenCalledWith(2000) // bounded — never a deploy's 30s hostage
    expect(mod.__isPosthogEnabled()).toBe(false)
    mod.captureUsage('encode_enqueued', 'majr')
    expect(captureMock).not.toHaveBeenCalled()
  })

  it('defaults the host to the US ingest endpoint', async () => {
    const { posthogNode, mod } = await loadPosthog({ POSTHOG_API_KEY: 'phc_test' })
    mod.initPosthog('web')
    expect(posthogNode.PostHog).toHaveBeenCalledWith('phc_test', {
      host: 'https://us.i.posthog.com',
      flushAt: 1,
    })
  })
})


describe('analyticsId', () => {
  it('percent-encodes segments so the pair is injective (identity names may contain /)', async () => {
    const { mod } = await loadPosthog({})
    // Raw concatenation would merge these two distinct tenants into 'a/b/c'.
    expect(mod.analyticsId({ account: 'a', product: 'b/c' })).toBe('a/b%2Fc')
    expect(mod.analyticsId({ account: 'a/b', product: 'c' })).toBe('a%2Fb/c')
    expect(mod.analyticsId({ account: 'majr', product: 'other' })).toBe('majr/other')
  })
})
