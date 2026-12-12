// Not named `sentry.ts`: `api/src/lib/sentry.ts` already claims that path, and
// the web tsconfig maps `src/*` to `web/src/*`, so an api file importing
// `src/lib/sentry` resolves here instead and type-checks against the wrong
// module.
import * as Sentry from '@sentry/react'

// SENTRY_DSN_WEB is inlined into the bundle at build time (redwood.toml lists it
// in includeEnvironmentVariables). Unset = no error reporting. A production
// image must pass it as a build argument: Vite reads it when it builds, not at runtime.
export const initErrorReporting = () => {
  const dsn = process.env.SENTRY_DSN_WEB || undefined

  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,

    // Local development would otherwise report every half-finished edit into the
    // same project as real artist crashes.
    enabled: process.env.NODE_ENV === 'production' && Boolean(dsn),

    // Errors only. Tracing and Session Replay each carry their own quota, and
    // Replay records the artist's screen — that is a privacy decision, not a
    // side effect of making crashes visible.
    tracesSampleRate: 0,
  })
}

export { captureException } from '@sentry/react'
