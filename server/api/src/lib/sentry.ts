import * as Sentry from '@sentry/serverless'

const environment = (process.env.ENV_NAME || 'LOCAL').toUpperCase()

Sentry.AWSLambda.init({
  dsn: process.env.SENTRY_DSN_API,
  tracesSampleRate: 0.2,
  environment,
  enabled: environment !== 'LOCAL', // disabled when running locally
  release: process.env.FLY_IMAGE_REF,
})

// Generic so the wrapper preserves the handler's exact signature — callers
// (and their tests) keep the real event/response types instead of Sentry's
// three-argument `Handler<any, any>`. The runtime object IS Sentry's wrapped
// handler; the cast only restores the type wrapHandler erases.
export const sentryWrapper = <H extends (event: any, context: any) => any>(
  handler: H
): H =>
  Sentry.AWSLambda.wrapHandler(handler, {
    captureAllSettledReasons: true,
    captureTimeoutWarning: false,
  }) as unknown as H

export { setUser, captureException } from '@sentry/serverless'

export default Sentry
