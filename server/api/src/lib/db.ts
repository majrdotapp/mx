// See https://www.prisma.io/docs/reference/tools-and-interfaces/prisma-client/constructor
// for options.

import { AsyncLocalStorage } from 'node:async_hooks'

import {
  findManyCursorConnection,
  Edge,
  ConnectionArguments,
  Connection,
} from '@devoxa/prisma-relay-cursor-connection'
import { PrismaClient, type Prisma as PrismaTypes } from '@prisma/client'
import { Prisma } from '@prisma/client/extension'
import type { GraphQLResolveInfo } from 'graphql'

import {
  LogLevel,
  emitLogLevels,
  handlePrismaLogging,
} from '@redwoodjs/api/logger'

import { logger } from './logger'

const DEFAULT_PAGE_SIZE = 5
const MAX_PAGE_SIZE = 25

// Ceiling for the legacy v1 list resolvers that accept a raw `limit` (songs,
// artists) and for admin "list everything" queries: a caller omitting limit
// must not receive the whole table. 100 is far above any real per-artist
// catalog and the current artist roster, so no legitimate caller is truncated
// (the iOS feed and artist detail rely on an artist's full song list; the
// paginated v2 queries clamp at MAX_PAGE_SIZE already).
export const MAX_UNPAGINATED_TAKE = 100

// Clamp a client-supplied limit for the v1 resolvers: an omitted limit gets
// the ceiling instead of "everything", an oversized one is capped, and a
// negative one is floored to 0 (a negative Prisma `take` means
// take-from-the-end, which no caller intends).
export const clampTake = (limit: number | null | undefined) =>
  Math.min(Math.max(limit ?? MAX_UNPAGINATED_TAKE, 0), MAX_UNPAGINATED_TAKE)

const logLevels: LogLevel[] = [
  // 'query' is handled separately below: Redwood's handlePrismaLogging would
  // log EVERY query, which is unaffordable volume in prod. We subscribe to the
  // query event ourselves and only log the slow ones.
  'info',
  'warn',
  'error',
]

// A query slower than this logs at warn. 200ms is far above a healthy indexed
// query on the Supabase pooler and far below anything a user would call fast.
// Override with SLOW_QUERY_MS (dot access — Redwood statically replaces
// process.env reads at build time). A mistyped value falls back rather than
// silencing (NaN) the signal.
const parsedSlowQueryMs = Number(process.env.SLOW_QUERY_MS)
const SLOW_QUERY_MS =
  Number.isFinite(parsedSlowQueryMs) && parsedSlowQueryMs > 0
    ? parsedSlowQueryMs
    : 200

/*
 * Instance of the Prisma Client
 */

export const prisma = new PrismaClient({
  // Event-based query logging alongside Redwood's stdout levels, so we can
  // filter to slow queries instead of logging the firehose.
  log: [...emitLogLevels(logLevels), { emit: 'event', level: 'query' }],
})

handlePrismaLogging({
  db: prisma,
  logger,
  logLevels,
})

// Slow-query log — the visibility layer for missing indexes and fat scans.
// Prisma's `query` event carries the SQL (with $1-style placeholders, never
// parameter values) and the engine-measured duration. The cast is needed
// because the client wasn't constructed with a literal log config, so TS can't
// narrow the event name; handlePrismaLogging does the same internally.
;(prisma as PrismaClient<PrismaTypes.PrismaClientOptions, 'query'>).$on(
  'query',
  (event: PrismaTypes.QueryEvent) => {
    if (event.duration >= SLOW_QUERY_MS) {
      logger.warn(
        { module: 'db', durationMs: event.duration, query: event.query },
        `slow query (${event.duration}ms)`
      )
    }
  }
)

// Per-request query counter — the early-warning signal for N+1 regressions.
// The GraphQL handler enters this store for each request (graphql.ts) and logs
// a warn when one request drives an excessive number of Prisma operations.
// Counted in the $extends query hook below (not the `query` log event) because
// the extension hook is guaranteed to run in the caller's async context, so
// AsyncLocalStorage attribution is exact. Code outside a request (jobs,
// scripts) has no store and counts nothing.
export const requestDbStats = new AsyncLocalStorage<{ queries: number }>()

// extend the prisma client to add relay-style pagination (https://relay.dev/graphql/connections.htm)
// and the per-request operation counter (see requestDbStats above)
export const db = prisma.$extends({
  name: 'findManyPaginated',
  query: {
    $allOperations({ args, query }) {
      const stats = requestDbStats.getStore()
      if (stats) stats.queries++
      return query(args)
    },
  },
  model: {
    $allModels: {
      async findManyPaginated<T>(
        this: T,
        baseArgs: Prisma.Args<T, 'findMany'>,
        args: ConnectionArguments,
        resolveInfo: GraphQLResolveInfo
      ): Promise<Connection<T, Edge<T>>> {
        const context = Prisma.getExtensionContext(this)

        const first = Math.min(
          Math.max(args.first ?? DEFAULT_PAGE_SIZE, 1),
          MAX_PAGE_SIZE
        )

        return await findManyCursorConnection<T>(
          (args) => (context as any).findMany({ ...args, ...baseArgs }),
          () => (context as any).count({ where: baseArgs.where }),
          { first, after: args.after },
          {
            resolveInfo,
            getCursor: (record) => ({ id: (record as any).id }),
            encodeCursor: (cursor) =>
              Buffer.from(JSON.stringify(cursor)).toString('base64'),
            decodeCursor: (cursor) => {
              try {
                return JSON.parse(
                  Buffer.from(cursor, 'base64').toString('ascii')
                )
              } catch (error) {
                throw new Error('Invalid cursor')
              }
            },
          }
        )
      },
    },
  },
})

// The client a `db.$transaction(async (tx) => …)` callback receives: the EXTENDED client (so its
// model methods match `db`'s exactly) minus the connection/transaction-management methods that
// don't exist inside an interactive transaction. Thread this into a helper that must run on the
// caller's transaction (e.g. the media-encoding reconcile applies a manifest and flips the upload
// terminal in one transaction). NB: Prisma's own `Prisma.TransactionClient` is the NON-extended
// base client and triggers a deep type-instantiation blow-up when its models are used, so derive
// from `db`.
export type PrismaTransactionClient = Omit<
  typeof db,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>
