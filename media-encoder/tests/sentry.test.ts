/**
 * Sentry wiring: disabled + no-op without SENTRY_DSN (the default), enabled and forwarding
 * with one. @sentry/node is mocked so nothing leaves the process; config reads env at import,
 * so each case loads the module fresh under a controlled env.
 */

import { describe, it, expect, afterEach, vi } from 'vitest'

vi.mock('@sentry/node', () => ({
  init: vi.fn(),
  setTag: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn().mockResolvedValue(true),
  // Error-only integrations we re-add after disabling defaults.
  onUncaughtExceptionIntegration: vi.fn(() => ({ name: 'OnUncaughtException' })),
  onUnhandledRejectionIntegration: vi.fn(() => ({ name: 'OnUnhandledRejection' })),
  linkedErrorsIntegration: vi.fn(() => ({ name: 'LinkedErrors' })),
  dedupeIntegration: vi.fn(() => ({ name: 'Dedupe' })),
  contextLinesIntegration: vi.fn(() => ({ name: 'ContextLines' })),
}))

const SENTRY_KEYS = ['SENTRY_DSN', 'SENTRY_ENVIRONMENT', 'SENTRY_RELEASE', 'NODE_ENV']

async function loadSentry(env: Record<string, string>) {
  vi.resetModules()
  for (const k of SENTRY_KEYS) vi.stubEnv(k, '')
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  const Sentry = await import('@sentry/node')
  const mod = await import('../src/sentry')
  return { Sentry, mod }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('sentry', () => {
  it('is disabled and a silent no-op without SENTRY_DSN', async () => {
    const { Sentry, mod } = await loadSentry({})
    mod.initSentry('web')

    expect(mod.__isSentryEnabled()).toBe(false)
    expect(Sentry.init).not.toHaveBeenCalled()
    // captureException must not throw and must not forward when disabled.
    expect(() =>
      mod.captureException(new Error('boom'), { tags: { jobId: 'j1' } })
    ).not.toThrow()
    expect(Sentry.captureException).not.toHaveBeenCalled()
    await expect(mod.flushSentry()).resolves.toBeUndefined()
  })

  it('initializes and forwards exceptions when SENTRY_DSN is set', async () => {
    const { Sentry, mod } = await loadSentry({
      SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1',
      SENTRY_ENVIRONMENT: 'test',
    })
    mod.initSentry('worker')

    expect(mod.__isSentryEnabled()).toBe(true)
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://key@o1.ingest.sentry.io/1',
        environment: 'test',
        sendDefaultPii: false,
        // Minimal error-only SDK: no default integrations, no OTEL provider, no sessions.
        defaultIntegrations: false,
        skipOpenTelemetrySetup: true,
      })
    )

    const initArg = (Sentry.init as unknown as { mock: { calls: unknown[][] } }).mock
      .calls[0][0] as {
      tracesSampleRate?: number
      integrations: { name: string }[]
      beforeSend: (e: {
        request?: unknown
        message?: string
        exception?: { values: { value: string }[] }
      }) => {
        request?: unknown
        message?: string
        exception?: { values: { value: string }[] }
      }
    }
    // Errors only: tracesSampleRate must NOT be passed (even 0 would enable v8 tracing).
    expect(initArg.tracesSampleRate).toBeUndefined()
    // Integrations is an explicit list with no RequestData / Http (perf/OTEL) members.
    const names = initArg.integrations.map((i) => i.name)
    expect(names).not.toContain('RequestData')
    expect(names).not.toContain('Http')
    expect(names).toContain('OnUncaughtException')
    // Release-health sessions. v8 had an autoSessionTracking flag, set false here; v9 removed it
    // and made sessions follow httpIntegration instead. Assert the structural fact that replaced
    // the flag — no Http integration means no session envelopes, whatever SENTRY_RELEASE says.
    expect(initArg).not.toHaveProperty('autoSessionTracking')
    // Privacy: beforeSend strips request data AND fully redacts the s3:// locator — including
    // a key that contains a SPACE (keys are unconstrained) — while keeping the message detail.
    const scrubbed = initArg.beforeSend({
      request: { headers: { authorization: 'Bearer secret' } },
      message: 'callback https://api.example.com/encodingCallback failed',
      exception: {
        values: [
          {
            value:
              'source object too large: 999 bytes > 500 limit for s3://media.example-public/user 123/video.mov',
          },
        ],
      },
    })
    expect(scrubbed.request).toBeUndefined()
    expect(scrubbed.exception?.values[0].value).toBe(
      'source object too large: 999 bytes > 500 limit for s3://<redacted>'
    )
    // http(s) URLs (no spaces) are redacted but surrounding detail survives.
    expect(scrubbed.message).toBe('callback https://<redacted> failed')

    const err = new Error('encode failed')
    mod.captureException(err, { tags: { process: 'worker', jobId: 'j1' } })
    expect(Sentry.captureException).toHaveBeenCalledWith(
      err,
      expect.objectContaining({ tags: expect.objectContaining({ jobId: 'j1' }) })
    )
  })
})
