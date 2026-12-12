import type { APIGatewayEvent } from 'aws-lambda'

import {
  verifyEvent,
  VerifyOptions,
  WebhookVerificationError,
} from '@redwoodjs/api/webhooks'

import { logger } from 'src/lib/logger'
import { captureException, sentryWrapper } from 'src/lib/sentry'
import { getStripe } from 'src/lib/stripe'
import {
  updateEntitlements,
  updateProduct,
} from 'src/services/products/products'
import {
  reconcileRefund,
  reconcileStripePayment,
} from 'src/services/transactions/transactions'

// Refund and dispute events name a PaymentIntent, never one of our
// transactions. The link between them is the transactionId stamped into the
// intent's metadata when we create it, so read it back from Stripe rather than
// keeping a second copy on our side that could drift. One extra API call, on an
// event that is rare by nature.
const refundTransactionForCharge = async (
  paymentIntentId: string | undefined,
  source: string
) => {
  if (!paymentIntentId) {
    return
  }

  const intent = await getStripe().paymentIntents.retrieve(paymentIntentId)
  const transactionId = intent.metadata?.transactionId

  // Intents this flow did not create — Checkout, artist subscriptions — carry no
  // transactionId and are not ours to reverse.
  if (!transactionId) {
    return
  }

  await reconcileRefund({ transactionId, source })
}

/**
 * The handler function is your code that processes http request events.
 * You can use return and throw to send a response or error, respectively.
 *
 * @typedef { import('aws-lambda').APIGatewayEvent } APIGatewayEvent
 * @typedef { import('aws-lambda').Context } Context
 * @param { APIGatewayEvent } event - an object which contains information from the invoker.
 * @param { Context } context - contains information about the invocation,
 * function, and execution environment.
 */
// sentryWrapper (same as graphql.ts): without it an uncaught throw here would
// only reach Sentry if a manual captureException fired first — and this
// handler sits on the durability path for purchases.
export const handler = sentryWrapper(async (event: APIGatewayEvent) => {
  return stripeWebhooks(event)
})

const stripeWebhooks = async (event: APIGatewayEvent) => {
  const webhookInfo = { webhook: 'stripe-webhooks' }

  const webhookLogger = logger.child({ webhookInfo })

  webhookLogger.trace('>> in stripe-webhooks')

  try {
    const options = {
      signatureHeader: 'stripe-signature',
      currentTimestampOverride: Math.floor(Date.now() / 1000),
    } as VerifyOptions

    try {
      verifyEvent('timestampSchemeVerifier', {
        event,
        secret: process.env.STRIPE_WEBHOOK_SECRET,
        options,
      })
    } catch (error) {
      logger.error(error)
      throw error
    }

    const body = JSON.parse(event.body)

    switch (body.type) {
      case 'entitlements.active_entitlement_summary.updated':
        await updateEntitlements({
          stripeCustomerId: body.data?.object?.customer,
          entitlements: body.data?.object?.entitlements?.data,
        })
        break

      // Durability for the Apple Pay rail. The iOS client calls completeTransaction
      // as soon as Stripe confirms, but that call can be lost — network drops, the
      // app is killed, the response never arrives. Stripe retries this event until
      // we 2xx, so a charge that landed always ends up granted.
      case 'payment_intent.succeeded': {
        const transactionId = body.data?.object?.metadata?.transactionId

        // Only intents this flow created carry a transactionId. Anything else
        // (Checkout, subscriptions) is not ours to settle.
        if (transactionId) {
          await reconcileStripePayment({
            paymentIntentId: body.data.object.id,
            transactionId,
          })
        }
        break
      }

      // The other half of the money story. A PaymentIntent stays "succeeded"
      // forever after a refund, so nothing on the purchase path can notice one;
      // it only arrives here. Without this a refunded buyer kept their content
      // and revenueReport went on paying the artist for the sale.
      case 'charge.refunded': {
        const charge = body.data?.object

        // A partial refund does not end the sale — the buyer still paid for
        // something — so only a charge refunded in full revokes access.
        const fullyRefunded =
          charge?.refunded === true &&
          (charge?.amount_refunded ?? 0) >= (charge?.amount ?? 0)

        if (fullyRefunded) {
          await refundTransactionForCharge(
            charge?.payment_intent,
            'stripe.charge.refunded'
          )
        }
        break
      }

      // A lost dispute is a refund with extra steps: the funds are gone and the
      // buyer should not keep the content. A won dispute leaves the sale alone.
      case 'charge.dispute.closed': {
        if (body.data?.object?.status === 'lost') {
          await refundTransactionForCharge(
            body.data?.object?.payment_intent,
            'stripe.charge.dispute.lost'
          )
        }
        break
      }

      case 'product.updated':
        await updateProduct({ productId: body.data?.object?.id })
        break

      case 'price.updated':
        await updateProduct({ productId: body.data?.object?.product })
        break

      default:
        // Log the event's IDENTITY, never its payload. A Stripe event body can
        // carry customer PII — email, name, address, phone on a `customer.*`
        // event — and this branch used to `console.log` the whole body, so that
        // PII sat in the platform log stream for anyone with Fly org access.
        // The type and id are enough to open the event in the Stripe dashboard,
        // which is where the payload should be read.
        //
        // Note this record now goes FURTHER than the old one did: `console.log`
        // writes straight to stdout and bypasses pino, so the dumps only ever
        // reached `fly logs` (a short-window backstop). `webhookLogger` fans out
        // to the PostHog Logs sink as well (src/lib/logger), which is durable
        // and queryable — safe here only because what is logged is now an
        // identifier pair rather than a payload. Keep it that way.
        //
        // Reaching this branch means an endpoint is subscribed to an event this
        // switch does not handle, so it is a `warn`, not an `info`: it is drift
        // between the Stripe dashboard and this file, and Stripe will keep
        // delivering until one of the two changes.
        webhookLogger.warn(
          { stripeEventType: body.type, stripeEventId: body.id },
          'Unhandled Stripe event type'
        )
    }

    return {
      headers: {
        'Content-Type': 'application/json',
      },
      statusCode: 200,
      body: JSON.stringify({ received: true }),
    }
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      webhookLogger.warn({ webhook: 'stripe-webhooks' }, 'Unauthorized')
      return {
        statusCode: 401,
      }
    } else {
      // This catch resolves the handler with a 500 so Stripe retries, which
      // means sentryWrapper never sees a rejection — capture explicitly, or
      // reconciliation/entitlement failures stay invisible to Sentry. A
      // persistent failure here delays a member's purchase.
      captureException(error)
      webhookLogger.error({ webhook: 'stripe-webhooks', error }, error.message)
      return {
        headers: {
          'Content-Type': 'application/json',
        },
        statusCode: 500,
        body: JSON.stringify({
          error: error.message,
        }),
      }
    }
  }
}
