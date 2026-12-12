import { useErrorHandler } from '@envelop/core'
import {
  JSONDefinition,
  JSONResolver,
  UUIDDefinition,
  UUIDResolver,
} from 'graphql-scalars'

import { createGraphQLHandler } from '@redwoodjs/graphql-server'

import directives from 'src/directives/**/*.{js,ts}'
import sdls from 'src/graphql/**/*.sdl.{js,ts}'
import services from 'src/services/**/*.{js,ts}'

import identityAuthDecoder from 'src/functions/identity/decoder'
import { checkAppStoreProductAmounts } from 'src/lib/appStorePricing'
import { getCurrentUser } from 'src/lib/auth'
import { requestDbStats } from 'src/lib/db'
import { graphqlErrorHandler } from 'src/lib/graphqlErrorHandler'
import { createLoaders } from 'src/lib/loaders'
import { logger } from 'src/lib/logger'
import { shouldThrottle } from 'src/lib/rateLimit'
import { sentryWrapper } from 'src/lib/sentry'
import { DecimalDefinition, DecimalResolver } from 'src/scalars/DecimalScalar'

import { lowerCaseKeys } from '../lib/util'

const CORS_ORIGINS = ['https://artists.getmx.app', 'http://localhost:3000/']

// CORS headers for responses produced before the GraphQL handler runs (the
// rate-limit 429). Without these the browser hides the response from the web
// client and a throttled artist sees an opaque network error instead of a 429.
const corsHeadersFor = (origin: string | undefined) => {
  const allowed =
    origin &&
    CORS_ORIGINS.some((o) => o.replace(/\/$/, '') === origin.replace(/\/$/, ''))

  return allowed
    ? {
        'access-control-allow-origin': origin,
        'access-control-allow-credentials': 'true',
        vary: 'Origin',
      }
    : {}
}

// Money-path configuration that would otherwise be checked for the first time
// by the first person trying to buy something. A bad APPSTORE_PRODUCT_AMOUNTS
// rejects every StoreKit purchase, so it should be found by whoever set it.
checkAppStoreProductAmounts()

// Build the GraphQL handler once at boot. The schema merge, service wiring
// and plugin setup are expensive; the server is long-running, so this must
// not happen per request.
const graphQLHandler = createGraphQLHandler({
  context: ({ context }) => {
    return {
      ...context,
      clientName: context?.request?.headers?.get('x-client-name'),
      // Fresh per request — loaders cache per-user data (follows,
      // entitlement-filtered posts) and must never outlive the request.
      loaders: createLoaders(),
    }
  },
  authDecoder: identityAuthDecoder,
  getCurrentUser,
  armorConfig: {
    maxDepth: {
      // The schema has a recursive cycle (Song.artist <-> Artist.songs), so a
      // hand-written query can nest arbitrarily deep and multiply resolver
      // fan-out on @skipAuth queries. The deepest legitimate client query is
      // 8 levels (iOS: artistsV2 > edges > node > songs > lyrics > commentary
      // > audio > path; web tops out at 5). 11 gives margin without allowing
      // a meaningful recursion attack.
      enabled: true,
      n: 11,
    },
    maxAliases: {
      // enabling maxAliases (default) interferes with swift-graphql
      // see https://escape.tech/graphql-armor/docs/plugins/max-aliases
      // and https://www.swift-graphql.com/docs/faq#my-queries-include-strange-alias-what-is-that-about
      enabled: false,
    },
  },
  loggerConfig: {
    logger,
    options: {
      data: false,
      operationName: true,
      query: false,
      requestId: true,
      excludeOperations: ['__REDWOOD__AUTH_GET_CURRENT_USER'],
    },
  },
  schemaOptions: {
    typeDefs: [JSONDefinition, UUIDDefinition, DecimalDefinition],
    resolvers: {
      JSON: JSONResolver,
      UUID: UUIDResolver,
      Decimal: DecimalResolver,
    },
  },
  directives,
  sdls,
  services,
  cors: {
    origin: CORS_ORIGINS,
    credentials: true,
  },
  extraPlugins: [useErrorHandler(graphqlErrorHandler)],
})

// A request that drives this many Prisma operations is almost certainly an N+1
// (a healthy request runs a handful; DataLoaders batch the fan-outs). Logged at
// warn with the operation name so a regression shows up in PostHog Logs before
// it shows up as latency. Override with QUERY_COUNT_WARN (dot access — Redwood
// statically replaces process.env reads at build).
const parsedQueryCountWarn = Number(process.env.QUERY_COUNT_WARN)
const QUERY_COUNT_WARN =
  Number.isFinite(parsedQueryCountWarn) && parsedQueryCountWarn > 0
    ? parsedQueryCountWarn
    : 50

// Best-effort operationName for the query-count warn log. Never throws.
const operationNameOf = (event): string | undefined => {
  try {
    const body = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString()
      : event.body
    const name = JSON.parse(body)?.operationName
    return typeof name === 'string' ? name : undefined
  } catch {
    return undefined
  }
}

export const handler = sentryWrapper(async (event, context) => {
  // HACK: support case-insensitive http headers
  event.headers = lowerCaseKeys(event.headers)

  // Per-IP rate limit, checked per request before any GraphQL work happens.
  // CORS preflights (OPTIONS) are exempt: they execute no GraphQL work, and a
  // non-2xx preflight response makes the browser reject the whole exchange as
  // an opaque CORS failure — hiding the 429 + Retry-After from the client the
  // limiter is trying to talk to. The real request that follows is limited.
  if (shouldThrottle(event.httpMethod, event.headers)) {
    return {
      statusCode: 429,
      headers: {
        'content-type': 'application/json',
        'retry-after': '30',
        ...corsHeadersFor(event.headers.origin),
      },
      body: JSON.stringify({ errors: [{ message: 'Too many requests' }] }),
    }
  }

  // Count Prisma operations for this request (see requestDbStats in db.ts).
  // AsyncLocalStorage carries the counter through the resolver tree without
  // touching any resolver code.
  const dbStats = { queries: 0 }
  const startedAt = Date.now()
  const response = await requestDbStats.run(dbStats, () =>
    graphQLHandler(event, context)
  )
  if (dbStats.queries >= QUERY_COUNT_WARN) {
    logger.warn(
      {
        module: 'graphql',
        queryCount: dbStats.queries,
        durationMs: Date.now() - startedAt,
        operationName: operationNameOf(event),
      },
      `request issued ${dbStats.queries} db operations (possible N+1)`
    )
  }
  return response
})
