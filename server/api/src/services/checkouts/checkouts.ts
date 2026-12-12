import type { MutationResolvers, QueryResolvers } from 'types/graphql'

import { context, ForbiddenError } from '@redwoodjs/graphql-server'

import { hasRole } from 'src/lib/auth'
import { db } from 'src/lib/db'
import { appUrl } from 'src/lib/env'
import { getStripe } from 'src/lib/stripe'
import * as products from 'src/services/products/products'

export const createCheckoutSession: MutationResolvers['createCheckoutSession'] =
  async ({ input }) => {
    const artist = await db.artist.findUnique({
      where: { id: input.artistId },
      include: { contact: true },
    })

    if (!artist) {
      throw new Error('Artist not found')
    }

    const product = await products.product({ id: input.productId })
    if (!product) {
      throw new Error('Product not found')
    }

    const hasPermission =
      hasRole('ADMIN') ||
      (hasRole('ARTIST') &&
        context.currentUser?.memberOf.some(
          (artist) => artist.id === input.artistId.toLowerCase()
        ))

    if (!hasPermission) {
      throw new ForbiddenError("You can't do that")
    }

    const stripe = getStripe()

    const session = await stripe.checkout.sessions.create({
      client_reference_id: artist.id,
      billing_address_collection: 'required',
      customer_email: artist.contact?.email,
      ui_mode: 'embedded',
      metadata: { artistId: artist.id },
      line_items: [{ price: product.defaultPriceId, quantity: 1 }],
      mode: 'subscription',
      return_url: `${appUrl}/account/${artist.slug}?tab=subscriptions&sessionId={CHECKOUT_SESSION_ID}`,
    })

    return {
      id: session.id,
      clientSecret: session.client_secret,
      status: session.status,
      paymentStatus: session.payment_status,
    }
  }

export const checkoutSession: QueryResolvers['checkoutSession'] = async ({
  id,
}) => {
  const stripe = getStripe()

  const session = await stripe.checkout.sessions.retrieve(id)

  return {
    id: session.id,
    clientSecret: session.client_secret,
    status: session.status,
    paymentStatus: session.payment_status,
  }
}

export const completeCheckoutSession: MutationResolvers['completeCheckoutSession'] =
  async ({ id }) => {
    const stripe = getStripe()
    const session = await stripe.checkout.sessions.retrieve(id)
    const artistId = session.client_reference_id

    await products.linkStripeCustomer({
      artistId,
      stripeCustomerId: session.customer as string,
      commerceEnabled: session.payment_status === 'paid',
    })

    await products.syncContact({
      artistId,
      customerDetails: session.customer_details,
    })

    return true
  }
