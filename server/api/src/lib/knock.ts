import { Knock } from '@knocklabs/node'
import type { AxiosInstance } from 'axios'

import { logger } from 'src/lib/logger'

/**
 * Every Knock request gets a deadline. Without one a peer that accepts the connection and never
 * answers holds a socket for its whole lifetime — a worker slot on the job path, and a request on
 * the GraphQL path, which had no bound at all (the 120s `JOB_TIMEOUT_MS` in src/jobs/thirdParty.ts
 * only covers the worker).
 *
 * It has to be applied here, to the constructed client, for two reasons.
 *
 * First, the SDK offers no hook: `KnockOptions` is `{ host?: string }` — no timeout, no
 * AbortSignal — and it builds its own axios instance inside the constructor.
 *
 * Second, and the part worth stating so nobody "simplifies" it away: src/lib/axios's
 * `axios.defaults.timeout` does NOT reach this client. `new Knock()` calls `axios.create()`, which
 * merges the root defaults once, at construction, and never re-reads them. This module does not
 * import src/lib/axios, so nothing forces that module's body to run first — and on the API server
 * it provably does not: functions/graphql.ts globs src/services/** before any src/lib/*, and
 * artistSignup -> artists -> projectFeedEvent -> here constructs the client before src/lib/axios
 * has executed. The snapshot would capture axios's own `timeout: 0` and stay unbounded forever.
 * (On the worker the import order happens to be favourable, but only by alphabetical accident —
 * renaming a file under src/jobs would silently flip it.)
 */
const KNOCK_TIMEOUT_MS = 10_000

// Knock is off when KNOCK_API_KEY is empty: every call site checks the key
// before it calls Knock. The SDK throws on an empty key, so the client gets a
// stand-in value then, and no request is ever sent with it.
const knock = new Knock(process.env.KNOCK_API_KEY || 'unset')

// A private field, so read it defensively: if a future SDK version renames it, this must say so
// rather than throw at import time and take the whole API down with it.
const client = (knock as unknown as { client?: AxiosInstance }).client

if (client?.defaults) {
  client.defaults.timeout = KNOCK_TIMEOUT_MS
} else {
  logger.warn(
    { module: 'knock' },
    'could not bound the Knock client: no axios instance on the SDK, so its requests are unbounded'
  )
}

export default knock
