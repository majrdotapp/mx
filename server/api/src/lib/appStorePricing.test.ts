import {
  checkAppStoreProductAmounts,
  getAppStoreProductAmounts,
  reportUnmappedProduct,
} from './appStorePricing'

// The whole point of this module is that a bad value is loud, so the tests
// assert on the logging as much as on the return.
const mockError = jest.fn()
const mockWarn = jest.fn()
const mockInfo = jest.fn()
const mockCapture = jest.fn()

jest.mock('src/lib/logger', () => ({
  logger: {
    error: (...args: unknown[]) => mockError(...args),
    warn: (...args: unknown[]) => mockWarn(...args),
    info: (...args: unknown[]) => mockInfo(...args),
  },
}))
jest.mock('src/lib/sentry', () => ({
  captureException: (...args: unknown[]) => mockCapture(...args),
}))
jest.mock('src/lib/env', () => ({
  get currentEnvironment() {
    return process.env.TEST_ENV_NAME ?? 'LOCAL'
  },
}))

const original = process.env.APPSTORE_PRODUCT_AMOUNTS

describe('getAppStoreProductAmounts', () => {
  beforeEach(() => {
    mockError.mockReset()
    mockWarn.mockReset()
    mockInfo.mockReset()
    mockCapture.mockReset()
    delete process.env.TEST_ENV_NAME
  })

  afterAll(() => {
    if (original === undefined) delete process.env.APPSTORE_PRODUCT_AMOUNTS
    else process.env.APPSTORE_PRODUCT_AMOUNTS = original
  })

  it('reads quoted decimals, the way the variable is actually written', () => {
    process.env.APPSTORE_PRODUCT_AMOUNTS = JSON.stringify({
      'app.majr.song': '6.99',
      'app.majr.song.premium': 12,
    })

    expect(getAppStoreProductAmounts()).toEqual({
      'app.majr.song': 6.99,
      'app.majr.song.premium': 12,
    })
    expect(mockError).not.toHaveBeenCalled()
  })

  it.each([
    ['not set', undefined],
    ['blank', '   '],
    ['not JSON', '{app.majr.song: 6.99}'],
    ['a JSON array', '["app.majr.song"]'],
    ['a JSON scalar', '"6.99"'],
    ['an empty object', '{}'],
    ['a price that is not a number', '{"app.majr.song":"six ninety nine"}'],
    ['a price of zero', '{"app.majr.song":"0"}'],
    ['a negative price', '{"app.majr.song":-1}'],
    ['a nested object', '{"app.majr.song":{"usd":"6.99"}}'],
  ])('refuses a map that is %s, and says so', (_label, value) => {
    // Each case is a distinct raw value, so the report throttle treats it as a
    // new configuration and fires rather than deduplicating against the last.
    if (value === undefined) delete process.env.APPSTORE_PRODUCT_AMOUNTS
    else process.env.APPSTORE_PRODUCT_AMOUNTS = value

    // Fail closed — a purchase cannot be priced against a map we do not trust.
    expect(getAppStoreProductAmounts()).toBeNull()
    // And loudly, in both channels. This is the defect: it used to be one warn.
    expect(mockError).toHaveBeenCalledTimes(1)
    expect(mockCapture).toHaveBeenCalledTimes(1)
  })

  it('never repeats a bad price into telemetry, whatever its shape', () => {
    // The parse-error fix did not cover this: `{"app.majr.song":"sk_live_..."}`
    // is valid JSON, so it parses cleanly, fails the price check, and used to
    // reach Sentry with the value interpolated in full — worse than the ten
    // characters the SyntaxError leaked.
    process.env.APPSTORE_PRODUCT_AMOUNTS = JSON.stringify({
      'app.majr.song': 'sk_live_notactuallyasecret',
    })

    expect(getAppStoreProductAmounts()).toBeNull()

    const reported = JSON.stringify([
      ...mockError.mock.calls,
      ...mockCapture.mock.calls.map((call) => String(call[0])),
    ])
    expect(reported).not.toContain('sk_live')
    // Still says which product and what kind of thing it is.
    expect(reported).toContain('app.majr.song')
    expect(reported).toContain('a string that is not a positive price')
  })

  it('raises one event per bad configuration, not one per purchase', () => {
    // Same defect the verifier had: every buyer retry reaches this path.
    process.env.APPSTORE_PRODUCT_AMOUNTS = '{"app.majr.song":"nope"}'
    mockError.mockReset()
    mockWarn.mockReset()
    mockCapture.mockReset()

    for (let attempt = 0; attempt < 25; attempt++) {
      getAppStoreProductAmounts()
    }

    expect(mockCapture).toHaveBeenCalledTimes(1)
    expect(mockError).toHaveBeenCalledTimes(1)
    expect(mockWarn).toHaveBeenCalledTimes(24)

    // A different wrong value is a different configuration: report it at once
    // rather than making someone wait out an interval keyed to the old one.
    process.env.APPSTORE_PRODUCT_AMOUNTS = '{"app.majr.song":"still nope"}'
    getAppStoreProductAmounts()
    expect(mockCapture).toHaveBeenCalledTimes(2)
  })

  it('names the offending product so the fix is obvious', () => {
    process.env.APPSTORE_PRODUCT_AMOUNTS = JSON.stringify({
      'app.majr.song': '6.99',
      'app.majr.song.broken': 'free',
    })

    getAppStoreProductAmounts()

    expect(mockError.mock.calls[0][0]).toContain('app.majr.song.broken')
  })

  it('leaks no part of the raw value, not even the prefix the parser quotes', () => {
    // The earlier version of this test only checked for the whole string, and
    // passed while ten characters escaped: Node's SyntaxError reads
    // `Unexpected token 's', "sk_live_ab"... is not valid JSON`, and that
    // message was being interpolated into both the log and the Sentry event.
    // Assert on the prefix, which is what actually leaked.
    process.env.APPSTORE_PRODUCT_AMOUNTS = 'sk_live_notactuallyasecret'

    getAppStoreProductAmounts()

    const reported = JSON.stringify([
      ...mockError.mock.calls,
      ...mockCapture.mock.calls.map((call) => String(call[0])),
    ])
    expect(reported).not.toContain('sk_live_no')
    expect(reported).not.toContain('sk_live')
    expect(reported).toContain('APPSTORE_PRODUCT_AMOUNTS')
  })

  it('re-reads the variable rather than caching the first answer', () => {
    process.env.APPSTORE_PRODUCT_AMOUNTS = JSON.stringify({ a: '1.00' })
    expect(getAppStoreProductAmounts()).toEqual({ a: 1 })

    process.env.APPSTORE_PRODUCT_AMOUNTS = JSON.stringify({ a: '2.00' })
    expect(getAppStoreProductAmounts()).toEqual({ a: 2 })
  })
})

describe('checkAppStoreProductAmounts', () => {
  beforeEach(() => {
    mockError.mockReset()
    mockWarn.mockReset()
    mockInfo.mockReset()
    mockCapture.mockReset()
  })

  afterAll(() => {
    delete process.env.TEST_ENV_NAME
    if (original === undefined) delete process.env.APPSTORE_PRODUCT_AMOUNTS
    else process.env.APPSTORE_PRODUCT_AMOUNTS = original
  })

  it('confirms a good map at startup', () => {
    process.env.TEST_ENV_NAME = 'PROD'
    process.env.APPSTORE_PRODUCT_AMOUNTS = JSON.stringify({ a: '1.00' })

    checkAppStoreProductAmounts()

    expect(mockInfo).toHaveBeenCalledWith(
      { products: 1 },
      'appStore: product price map loaded'
    )
    expect(mockError).not.toHaveBeenCalled()
  })

  it('raises a missing map on prod, where it means no song can be sold', () => {
    process.env.TEST_ENV_NAME = 'PROD'
    delete process.env.APPSTORE_PRODUCT_AMOUNTS

    checkAppStoreProductAmounts()

    expect(mockError).toHaveBeenCalledTimes(1)
    expect(mockCapture).toHaveBeenCalledTimes(1)
  })

  it('only warns off prod, where having no StoreKit rail is normal', () => {
    process.env.TEST_ENV_NAME = 'LOCAL'
    delete process.env.APPSTORE_PRODUCT_AMOUNTS

    checkAppStoreProductAmounts()

    expect(mockWarn).toHaveBeenCalledTimes(1)
    expect(mockError).not.toHaveBeenCalled()
    expect(mockCapture).not.toHaveBeenCalled()
  })
})

describe('reportUnmappedProduct', () => {
  beforeEach(() => {
    mockError.mockReset()
    mockWarn.mockReset()
    mockCapture.mockReset()
  })

  it('raises one event per product, however often the purchase is retried', () => {
    // The first version was not throttled, on the reasoning that reaching it
    // needs a genuine Apple-signed JWS and so a real purchase. But the
    // transaction stays PENDING when this rejects, and the client retries an
    // unfinished StoreKit purchase on every launch — so one purchase of one
    // unmapped tier emitted events indefinitely.
    for (let attempt = 0; attempt < 25; attempt++) {
      reportUnmappedProduct('app.majr.song.newtier')
    }

    expect(mockCapture).toHaveBeenCalledTimes(1)
    expect(mockError).toHaveBeenCalledTimes(1)
    expect(mockWarn).toHaveBeenCalledTimes(24)
    expect(String(mockCapture.mock.calls[0][0])).toContain(
      'app.majr.song.newtier'
    )
  })

  it('does not let one unmapped product silence another', () => {
    // Keyed per product rather than globally: a second tier going unmapped is
    // new information, not a repetition of the first.
    reportUnmappedProduct('app.majr.song.tier-a')
    reportUnmappedProduct('app.majr.song.tier-b')

    expect(mockCapture).toHaveBeenCalledTimes(2)
  })
})
