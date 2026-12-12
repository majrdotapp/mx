import type { ErrorHandler } from '@envelop/core'
import type { GraphQLError } from 'graphql'

import { captureException } from 'src/lib/sentry'

/**
 * Auth guards throw these `extensions.code` values on the resolved request: an
 * anonymous caller (`AuthenticationError` → UNAUTHENTICATED) or one lacking the
 * role (`ForbiddenError` → FORBIDDEN). Expected client rejections, not server
 * faults ("You must be signed in", "You don't have access").
 */
const EXPECTED_AUTH_ERROR_CODES = new Set(['UNAUTHENTICATED', 'FORBIDDEN'])

/**
 * Read the GraphQL error code off the error or, when graphql-js has wrapped a
 * thrown resolver error in a located `GraphQLError`, off its `originalError`.
 */
const errorCode = (error: unknown): unknown => {
  const graphqlError = error as Partial<GraphQLError>
  return (
    graphqlError?.extensions?.code ??
    (graphqlError?.originalError as Partial<GraphQLError> | undefined)
      ?.extensions?.code
  )
}

/**
 * A malformed `Authorization` header trips Redwood's auth-context plugin, which
 * rethrows with a generic `Exception in getAuthenticationContext:` prefix and no
 * `extensions.code`. Match the specific invalid-header message only — NOT the
 * prefix — so a real decoder or JWKS failure wrapped with the same prefix still
 * reaches Sentry.
 */
const INVALID_AUTH_HEADER_MESSAGE = 'The `Authorization` header is not valid.'
const isInvalidAuthHeader = (error: unknown): boolean =>
  error instanceof Error && error.message.endsWith(INVALID_AUTH_HEADER_MESSAGE)

/**
 * Is this an expected client rejection rather than a server fault?
 *
 * - Parse and validate failures are malformed or schema-invalid queries —
 *   always a client mistake (bad clients, scanners), never a server bug. The raw
 *   GraphQL.js errors in these phases may not carry an `extensions.code`, so key
 *   off the `phase` rather than a code (for example, introspection probes).
 * - Auth-guard rejections on the resolved request carry a known code.
 * - A malformed `Authorization` header arrives as a bare Error with no code.
 */
const isExpectedClientError = (
  error: unknown,
  phase: Parameters<ErrorHandler>[0]['phase']
): boolean => {
  if (phase === 'parse' || phase === 'validate') {
    return true
  }

  const code = errorCode(error)
  return (
    (typeof code === 'string' && EXPECTED_AUTH_ERROR_CODES.has(code)) ||
    isInvalidAuthHeader(error)
  )
}

/**
 * Reports every unexpected GraphQL error to Sentry, and skips expected client
 * rejections (see {@link isExpectedClientError}).
 *
 * `useErrorHandler` invokes this with a single `{ errors, context, phase }`
 * payload — never a bare array. This was previously written as
 * `(errors) => { if (errors?.length > 0) ... }`, which reads `.length` off that
 * payload object: always `undefined`, so the body never ran and every GraphQL
 * error was dropped before it reached Sentry or the log sink. The signature had been
 * correct against an older @envelop/core and went silently dead on the upgrade
 *.
 *
 * Annotating as `ErrorHandler` is the guard against a repeat: the next time
 * envelop changes this shape, `yarn rw type-check api` fails instead of the
 * pipeline going quiet.
 *
 * Sentry only — the omission of a logger call is deliberate. Redwood's own
 * `useRedwoodLogger` already logs GraphQL errors, and it does so better: its
 * record carries `operationName` and `requestId` (ours carried neither), and it
 * grades expected auth failures as `warn` where a blanket `logger.error` here
 * marked them `error`. Logging again from this handler produced a second, less
 * useful copy of every error and inflated the error stream. Sentry
 * capture is the part Redwood does NOT do, and is why this handler exists. The
 * expected rejections skipped above are still logged by Redwood, so they are not
 * lost — only kept out of Sentry.
 *
 * No empty-array check: every call site inside the plugin already guards on
 * there being at least one error before invoking the handler.
 */
export const graphqlErrorHandler: ErrorHandler = ({ errors, phase }) => {
  errors.forEach((error) => {
    if (isExpectedClientError(error, phase)) {
      return
    }
    captureException(error)
  })
}
