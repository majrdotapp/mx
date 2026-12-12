import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { describeAppStoreConfigGap, reportAppStoreConfigGap } from './appStore'

const mockError = jest.fn()
const mockWarn = jest.fn()
const mockCapture = jest.fn()

jest.mock('src/lib/logger', () => ({
  logger: {
    warn: (...args: unknown[]) => mockWarn(...args),
    error: (...args: unknown[]) => mockError(...args),
    info: jest.fn(),
  },
}))
jest.mock('src/lib/sentry', () => ({
  captureException: (...args: unknown[]) => mockCapture(...args),
}))

// A directory that looks like a real APPLE_ROOT_CERTS_DIR, so a test about one
// variable is not answered by a complaint about another.
let certsDir: string

const env = {
  APPSTORE_ENVIRONMENT: process.env.APPSTORE_ENVIRONMENT,
  APPLE_ROOT_CERTS_DIR: process.env.APPLE_ROOT_CERTS_DIR,
  APPLE_APP_APPLE_ID: process.env.APPLE_APP_APPLE_ID,
}

describe('describeAppStoreConfigGap', () => {
  beforeAll(() => {
    certsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apple-roots-'))
    fs.writeFileSync(path.join(certsDir, 'AppleRootCA-G3.cer'), 'not a real CA')
  })

  afterAll(() => {
    fs.rmSync(certsDir, { recursive: true, force: true })
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  beforeEach(() => {
    process.env.APPSTORE_ENVIRONMENT = 'production'
    process.env.APPLE_ROOT_CERTS_DIR = certsDir
    process.env.APPLE_APP_APPLE_ID = '1234567890'
  })

  it('names a missing environment', () => {
    delete process.env.APPSTORE_ENVIRONMENT

    expect(describeAppStoreConfigGap()).toContain('APPSTORE_ENVIRONMENT')
  })

  it('separates an unset certificate directory from an empty one', () => {
    delete process.env.APPLE_ROOT_CERTS_DIR
    expect(describeAppStoreConfigGap()).toContain('APPLE_ROOT_CERTS_DIR')

    process.env.APPLE_ROOT_CERTS_DIR = fs.mkdtempSync(
      path.join(os.tmpdir(), 'apple-roots-empty-')
    )
    expect(describeAppStoreConfigGap()).toContain('holds no certificates')
  })

  it('reports an unset app id on production', () => {
    delete process.env.APPLE_APP_APPLE_ID

    expect(describeAppStoreConfigGap()).toContain('APPLE_APP_APPLE_ID')
  })

  // The gap: getVerifier ran these through Number() and
  // treated NaN/0 as absent, while this function only asked whether the
  // variable was set. Every purchase blocked, and the event explaining it said
  // "no missing variable found".
  it.each(['abc', '0', '   ', '-1', '12.5', '1e3abc'])(
    'reports an app id of %p as faulty rather than present',
    (value) => {
      process.env.APPLE_APP_APPLE_ID = value

      const gap = describeAppStoreConfigGap()

      expect(gap).toContain('APPLE_APP_APPLE_ID')
      expect(gap).not.toContain('no missing variable found')
    }
  )

  it('never quotes the value back, in case the wrong thing pasted in is a secret', () => {
    process.env.APPLE_APP_APPLE_ID = 'sk_live_notactuallyasecret'

    expect(describeAppStoreConfigGap()).not.toContain(
      'sk_live_notactuallyasecret'
    )
  })

  it('raises one Sentry event per cached failure, not one per purchase', () => {
    // Apple redelivers, buyers retry, and every attempt reaches this path. An
    // event each would spend the telemetry budget restating one fact and bury
    // the alert that gets StoreKit selling again.
    delete process.env.APPSTORE_ENVIRONMENT
    mockError.mockReset()
    mockWarn.mockReset()
    mockCapture.mockReset()

    for (let attempt = 0; attempt < 25; attempt++) {
      reportAppStoreConfigGap('test')
    }

    expect(mockCapture).toHaveBeenCalledTimes(1)
    expect(mockError).toHaveBeenCalledTimes(1)
    // The repetitions still count the losses, just not into Sentry.
    expect(mockWarn).toHaveBeenCalledTimes(24)
  })

  it('accepts a well-formed app id, and says nothing about it', () => {
    expect(describeAppStoreConfigGap()).not.toContain('APPLE_APP_APPLE_ID')
  })

  it('ignores the app id entirely on sandbox, where Apple does not need it', () => {
    process.env.APPSTORE_ENVIRONMENT = 'sandbox'
    delete process.env.APPLE_APP_APPLE_ID

    expect(describeAppStoreConfigGap()).not.toContain('APPLE_APP_APPLE_ID')
  })
})
