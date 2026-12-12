import * as Sentry from '@sentry/react'

import { initErrorReporting } from './errorReporting'

jest.mock('@sentry/react', () => ({
  init: jest.fn(),
  captureException: jest.fn(),
}))

const init = Sentry.init as jest.Mock

// The DSN comes from SENTRY_DSN_WEB. Reporting is on only in a production
// build that has a DSN, so a fork without Sentry sends nothing anywhere.
const DSN = 'https://public@o1.ingest.sentry.io/1'

describe('initErrorReporting', () => {
  const nodeEnv = process.env.NODE_ENV
  const dsnEnv = process.env.SENTRY_DSN_WEB

  beforeEach(() => init.mockClear())
  afterEach(() => {
    process.env.NODE_ENV = nodeEnv
    if (dsnEnv === undefined) delete process.env.SENTRY_DSN_WEB
    else process.env.SENTRY_DSN_WEB = dsnEnv
  })

  it('passes the DSN from SENTRY_DSN_WEB', () => {
    process.env.SENTRY_DSN_WEB = DSN

    initErrorReporting()

    expect(init.mock.calls[0][0].dsn).toBe(DSN)
  })

  it('stays off outside production', () => {
    process.env.SENTRY_DSN_WEB = DSN

    initErrorReporting()

    expect(init.mock.calls[0][0].enabled).toBe(false)
  })

  it('turns on in a production build that has a DSN', () => {
    process.env.NODE_ENV = 'production'
    process.env.SENTRY_DSN_WEB = DSN

    initErrorReporting()

    expect(init.mock.calls[0][0].enabled).toBe(true)
  })

  it('stays off in production when SENTRY_DSN_WEB is empty', () => {
    process.env.NODE_ENV = 'production'
    process.env.SENTRY_DSN_WEB = ''

    initErrorReporting()

    expect(init.mock.calls[0][0]).toMatchObject({ dsn: undefined, enabled: false })
  })

  it('does not opt into tracing or replay', () => {
    // Both carry their own quota, and Replay records the artist's screen.
    const options = (initErrorReporting(), init.mock.calls[0][0])

    expect(options.tracesSampleRate).toBe(0)
    expect(options.replaysSessionSampleRate).toBeUndefined()
  })
})
