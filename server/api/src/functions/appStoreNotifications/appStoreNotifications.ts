import type { APIGatewayEvent } from 'aws-lambda'

import {
  reportAppStoreConfigGap,
  verifyAppStoreNotification,
} from 'src/lib/appStore'
import { logger } from 'src/lib/logger'
import { captureException, sentryWrapper } from 'src/lib/sentry'
import { reconcileRefund } from 'src/services/transactions/transactions'

/**
 * App Store Server Notifications V2.
 *
 * The StoreKit rail had no way to learn about a refund. The JWS a purchase
 * presents only carries revocations Apple knew about when it signed, so a
 * refund issued a day later was invisible: the buyer kept the song and
 * revenueReport kept paying the artist for it. Apple only tells you through
 * this endpoint, which is why it exists.
 *
 * Authentication is the signature itself — Apple signs the payload with a
 * certificate chaining to its root CAs, so a body that does not verify is a
 * body from someone else. There is no shared secret here to configure or leak.
 *
 * Register the URL (https://<your API host>/appStoreNotifications) in App Store
 * Connect under App Information → App Store Server Notifications, for both the
 * production and sandbox environments. Verification also needs
 * APPSTORE_ENVIRONMENT, APPLE_ROOT_CERTS_DIR and APPLE_APP_APPLE_ID — the same
 * env the purchase path needs — and fails closed without them.
 *
 * Apple retries a non-2xx five times, at roughly 1h, 12h, 24h, 48h and 72h, and
 * then gives up for good. So a transient failure here is recoverable and a
 * permanent one is not, and the budget is three days rather than forever: we
 * 200 on anything we have deliberately decided not to act on, and 500 only when
 * something genuinely went wrong and a retry could still help.
 */
// Apple echoes appAccountToken in the casing the client sent (Swift's
// UUID.uuidString is uppercase), so match either.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const handler = sentryWrapper(async (event: APIGatewayEvent) => {
  return appStoreNotifications(event)
})

const appStoreNotifications = async (event: APIGatewayEvent) => {
  const notificationLogger = logger.child({
    webhook: 'appStoreNotifications',
  })

  // A body we cannot even parse is not one Apple signed, and re-sending the
  // same bytes will not change that. Parsed outside the try below so it leaves
  // by the 401 door with every other unverifiable payload, instead of falling
  // through to the catch-all 500 and spending five retries over three days.
  let body: { signedPayload?: string }
  try {
    body = JSON.parse(event.body ?? '{}')
  } catch {
    notificationLogger.warn('rejected a body that is not JSON')
    return { statusCode: 401 }
  }

  try {
    const result = await verifyAppStoreNotification(body.signedPayload)

    if (result.status !== 'verified') {
      // Two very different failures used to leave by the same door. A body we
      // cannot verify is unauthenticated: 401, because re-sending the same
      // unsigned bytes will never verify. A verifier we never configured is our
      // own bug, and answering it with a 401 spends Apple's five retries on a
      // problem the sender cannot fix — after which the refund is gone and
      // nothing anywhere says so. Ask for the retry, and make the noise that
      // gets it fixed inside the three days we have.
      if (result.status === 'unconfigured') {
        // Throttled inside: Apple redelivers, and one Sentry event per delivery
        // would bury the one that matters.
        reportAppStoreConfigGap(
          'appStoreNotifications: refunds cannot be reconciled'
        )
        return {
          headers: { 'Content-Type': 'application/json' },
          statusCode: 500,
          body: JSON.stringify({ error: 'verification unavailable' }),
        }
      }

      notificationLogger.warn('rejected an unverifiable notification')
      return { statusCode: 401 }
    }

    const { notificationType, subtype, notificationUUID, appAccountToken } =
      result.notification

    switch (notificationType) {
      // REFUND: Apple refunded the purchase. REVOKE: the buyer lost access
      // another way — family sharing withdrawn, most often. Both mean the same
      // thing to us: the sale is over and the content goes with it.
      case 'REFUND':
      case 'REVOKE': {
        // appAccountToken is the id we stamped on the StoreKit purchase, so it
        // is our Transaction id. Apple echoes it uppercase (Swift's
        // UUID.uuidString); Postgres compares uuid values case-insensitively,
        // so the lookup works either way.
        // Shape-check before the lookup. transaction.id is a Postgres uuid, so
        // a token that is not one makes Prisma throw rather than miss, and that
        // throw would reach the catch below as a 500 — asking Apple to redeliver
        // a token that can never resolve. A token we cannot use is the same
        // situation whether it is absent or malformed: not ours, nothing to
        // reconcile, and no reason to make Apple come back.
        if (!appAccountToken || !UUID.test(appAccountToken)) {
          notificationLogger.warn(
            { notificationType, notificationUUID, appAccountToken },
            'notification carries no usable appAccountToken; nothing to reconcile'
          )
          break
        }

        await reconcileRefund({
          transactionId: appAccountToken,
          source: `appstore.${notificationType}`,
        })
        break
      }

      default:
        // Log the identity, not the payload — the same rule the Stripe webhook
        // follows. Apple sends subscription and renewal types this app does not
        // sell; they are noise here, not drift, so this is info rather than
        // warn. REFUND_REVERSED (Apple undid a refund) is the one worth
        // revisiting: today the buyer has to purchase again.
        notificationLogger.info(
          { notificationType, subtype, notificationUUID },
          'unhandled App Store notification type'
        )
    }

    return {
      headers: { 'Content-Type': 'application/json' },
      statusCode: 200,
      body: JSON.stringify({ received: true }),
    }
  } catch (error) {
    // Resolving with a 500 means sentryWrapper never sees a rejection, so
    // capture explicitly — a silent failure here is a refunded buyer keeping
    // paid content and an artist being paid for a sale that was reversed.
    captureException(error)
    notificationLogger.error({ error }, error.message)
    return {
      headers: { 'Content-Type': 'application/json' },
      statusCode: 500,
      body: JSON.stringify({ error: error.message }),
    }
  }
}
