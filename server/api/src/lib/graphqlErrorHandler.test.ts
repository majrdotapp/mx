import { graphqlErrorHandler } from 'src/lib/graphqlErrorHandler'
import { logger } from 'src/lib/logger'
import { captureException } from 'src/lib/sentry'

// Stubbed rather than spied on: importing the real sentry lib runs
// Sentry.AWSLambda.init() at module load, and the real logger opens an OTLP
// exporter. Neither belongs in a unit test of the handler's fan-out. The logger
// stub stays so the "does not log" assertion below is meaningful.
jest.mock('src/lib/sentry', () => ({
  captureException: jest.fn(),
}))
jest.mock('src/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
}))

describe('graphqlErrorHandler', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('reports every error in the payload to Sentry', () => {
    const first = new Error('first failure')
    const second = new Error('second failure')

    graphqlErrorHandler({
      errors: [first, second],
      context: {},
      phase: 'execution',
    })

    expect(captureException).toHaveBeenCalledTimes(2)
    expect(captureException).toHaveBeenCalledWith(first)
    expect(captureException).toHaveBeenCalledWith(second)
  })

  // Redwood's useRedwoodLogger already logs GraphQL errors, with operationName
  // and requestId attached and with expected auth failures graded `warn`. This
  // handler logging as well produced a second, context-free copy at `error`
  // severity. Pin the omission so it isn't "helpfully" restored.
  it('does not log — Redwood already logs GraphQL errors with more context', () => {
    graphqlErrorHandler({
      errors: [new Error('boom')],
      context: {},
      phase: 'execution',
    })

    expect(logger.error).not.toHaveBeenCalled()
    expect(logger.warn).not.toHaveBeenCalled()
    expect(logger.info).not.toHaveBeenCalled()
  })

  // The regression this file exists for. useErrorHandler passes ONE
  // `{ errors, context, phase }` payload. A handler that treats the payload as
  // the error array itself reads `undefined` and silently reports nothing —
  // which is exactly how every GraphQL error went missing from Sentry. A real
  // fault surfaces in the context or execution phase; assert both land.
  it.each(['context', 'execution'] as const)(
    'reports a genuine error raised during the %s phase',
    (phase) => {
      const error = new Error(`${phase} failure`)

      graphqlErrorHandler({ errors: [error], context: {}, phase })

      expect(captureException).toHaveBeenCalledTimes(1)
      expect(captureException).toHaveBeenCalledWith(error)
    }
  )

  // Parse and validate failures are malformed or schema-invalid queries — always
  // a client mistake (bad clients, scanners), never a server bug. The raw
  // GraphQL.js errors in these phases may not carry an extensions.code, so the
  // handler keys off the phase, not a code (for example, introspection probes).
  it.each(['parse', 'validate'] as const)(
    'skips every %s-phase error (malformed / invalid query)',
    (phase) => {
      const error = new Error(
        'GraphQL introspection has been disabled, but the requested query contained the field "queryType"'
      )

      graphqlErrorHandler({ errors: [error], context: {}, phase })

      expect(captureException).not.toHaveBeenCalled()
    }
  )

  // Auth guards reject the resolved request with a known code. A GraphQL error
  // carries the code directly; a resolver throw arrives wrapped, with the code on
  // `originalError`. Both must be skipped.
  it.each([
    ['UNAUTHENTICATED', 'You must be signed in to do that.'],
    ['FORBIDDEN', "You don't have access to do that."],
  ])('does not report an expected %s error to Sentry', (code, message) => {
    const direct = Object.assign(new Error(message), { extensions: { code } })
    const wrapped = Object.assign(new Error(message), {
      originalError: Object.assign(new Error(message), {
        extensions: { code },
      }),
    })

    graphqlErrorHandler({
      errors: [direct, wrapped],
      context: {},
      phase: 'execution',
    })

    expect(captureException).not.toHaveBeenCalled()
  })

  // A malformed `Authorization` header trips Redwood's auth-context plugin, which
  // rethrows as a bare Error (no extensions.code) ending in this message.
  // Match it so it too stays out of Sentry.
  it('does not report a malformed Authorization header to Sentry', () => {
    const error = new Error(
      'Exception in getAuthenticationContext: The `Authorization` header is not valid.'
    )

    graphqlErrorHandler({ errors: [error], context: {}, phase: 'context' })

    expect(captureException).not.toHaveBeenCalled()
  })

  // Redwood wraps ANY auth-context failure with the same prefix. A real decoder
  // or JWKS outage must NOT be suppressed — matching the whole prefix would blind
  // Sentry to sign-in outages. Only the specific invalid-header message is noise.
  it('still reports a non-header getAuthenticationContext failure (e.g. JWKS outage)', () => {
    const error = new Error(
      'Exception in getAuthenticationContext: request to JWKS endpoint failed'
    )

    graphqlErrorHandler({ errors: [error], context: {}, phase: 'context' })

    expect(captureException).toHaveBeenCalledTimes(1)
    expect(captureException).toHaveBeenCalledWith(error)
  })

  // BAD_USER_INPUT is deliberately NOT filtered: majr throws UserInputError on
  // the purchase/payment path, where a burst can signal a real defect. Pin that
  // it still reaches Sentry so the exclusion isn't "tidied" into the auth set.
  it('still reports a BAD_USER_INPUT error to Sentry', () => {
    const error = Object.assign(new Error('This item is not for sale'), {
      extensions: { code: 'BAD_USER_INPUT' },
    })

    graphqlErrorHandler({ errors: [error], context: {}, phase: 'execution' })

    expect(captureException).toHaveBeenCalledTimes(1)
    expect(captureException).toHaveBeenCalledWith(error)
  })

  // The filter must not swallow real faults. An unexpected error — even one that
  // carries an unrelated code — still reaches Sentry alongside skipped siblings.
  it('still reports a genuine error mixed in with expected rejections', () => {
    const skipped = Object.assign(new Error('You must be signed in to do that.'), {
      extensions: { code: 'UNAUTHENTICATED' },
    })
    const genuine = new Error('syncArtistContact failed: 500 from Resend')

    graphqlErrorHandler({
      errors: [skipped, genuine],
      context: {},
      phase: 'execution',
    })

    expect(captureException).toHaveBeenCalledTimes(1)
    expect(captureException).toHaveBeenCalledWith(genuine)
  })
})
