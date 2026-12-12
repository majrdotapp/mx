import type { Prisma, ContactType } from '@prisma/client'
import type Stripe from 'stripe'
import type { QueryResolvers } from 'types/graphql'

import { db } from 'src/lib/db'
import { artistEarnings, majrPlatformFeeRate } from 'src/lib/fees'
import { logger } from 'src/lib/logger'
import { getStripe } from 'src/lib/stripe'
import { ttlCache } from 'src/lib/ttlCache'

import { updateContactRecord } from '../contacts/contacts'
import { PAID_SONG_PRICE } from '../songs/songs'

export const linkStripeCustomer = async ({
  artistId,
  stripeCustomerId,
  commerceEnabled,
}) => {
  const stripe = getStripe()

  // add stripeCustomerId to artist
  await db.artist.update({
    where: { id: artistId },
    data: {
      stripeCustomerId,
      commerceEnabled,
    },
  })

  // add artistId to stripe customer metadata
  await stripe.customers.update(stripeCustomerId, {
    metadata: { artistId },
  })
}

export const updateEntitlements = async ({
  stripeCustomerId,
  entitlements,
}) => {
  // Guard against a falsy stripeCustomerId: Prisma treats a `where` whose only
  // field is `undefined` as no filter, so updateMany would flip commerceEnabled
  // for every artist. Bail out rather than risk a mass update.
  if (!stripeCustomerId) {
    logger.warn(
      'updateEntitlements called without a stripeCustomerId; skipping update'
    )
    return
  }

  await db.artist.updateMany({
    where: { stripeCustomerId },
    data: {
      commerceEnabled: entitlements?.some(
        (e) =>
          e.lookup_key === process.env.STRIPE_COMMERCE_ENTITLEMENT_LOOKUP_KEY
      ),
    },
  })
}

export const syncContact = async ({ artistId, customerDetails }) => {
  const artist = await db.artist.findUnique({
    where: { id: artistId },
    include: { contact: true },
  })

  const contactData = {
    firstName: customerDetails.name.split(' ')[0],
    lastName: customerDetails.name.split(' ')[1],
    email: customerDetails.email ?? undefined,
    phone: customerDetails.phone ?? undefined,
    country: customerDetails.address?.country ?? undefined,
    street: customerDetails.address?.line1 ?? undefined,
    street2: customerDetails.address?.line2 ?? undefined,
    city: customerDetails.address?.city ?? undefined,
    state: customerDetails.address?.state ?? undefined,
    zip: customerDetails.address?.postal_code ?? undefined,
    type: 'ARTIST' as ContactType,
  }

  if (artist.contact) {
    await updateContactRecord({
      id: artist.contact.id,
      input: contactData,
    })
  } else {
    await db.artist.update({
      where: { id: artistId },
      data: {
        contact: {
          create: contactData,
        },
      },
    })
  }
}

export const syncProducts = async () => {
  const stripe = getStripe()

  const products = await stripe.products.list()

  for (const product of products.data) {
    await updateProduct({ productId: product.id })
  }
}

export const updateProduct = async ({ productId }) => {
  const stripe = getStripe()

  const product = await stripe.products.retrieve(productId, {
    expand: ['default_price'],
  })

  const price = product.default_price as Stripe.Price

  if (!price) {
    logger.warn('Product not found in stripe', { productId })
    return
  }

  const marketingFeatures =
    product.marketing_features?.map((f) => f.name).filter(Boolean) ?? []

  const productFeatures = await stripe.products.listFeatures(productId)
  const productFeature = productFeatures?.data?.[0]

  if (!productFeature) {
    logger.warn('No features for product', { productId })
    return
  }

  const entitlement = productFeature.entitlement_feature
  if (!entitlement) {
    logger.warn('No entitlements for product', { productId })
    return
  }

  const data: Prisma.ProductCreateInput = {
    id: product.id,
    name: product.name,
    marketingFeatures,
    defaultPrice: price.unit_amount,
    defaultPriceId: price.id,
    featureId: productFeature.id,
    entitlementId: entitlement.id,
    entitlementLookupKey: entitlement.lookup_key,
    recurringInterval: price.recurring?.interval,
  }

  const upserted = await db.product.upsert({
    where: { id: productId },
    update: {
      ...data,
      id: undefined,
    },
    create: data,
  })

  // Product rows only change here (Stripe webhooks + syncProducts), so this is
  // the one bust site the products cache needs.
  productsCache.clear()

  return upserted
}

// The product catalog is a handful of near-static rows read on essentially
// every app open. Cache for 60s: a Stripe-driven product change propagates
// within a minute, which is harmless for pricing display. Exported for tests.
export const productsCache = ttlCache(() => db.product.findMany())

export const products: QueryResolvers['products'] = async () => {
  const _products = await productsCache.get()
  return _products.map((p) => ({
    ...p,
    defaultPrice: `${p.defaultPrice}e-2`,
    recurringInterval: p.recurringInterval?.toUpperCase(),
  }))
}

export const product: QueryResolvers['product'] = async ({ id }) => {
  const product = await db.product.findUnique({
    where: { id },
  })

  if (!product) {
    return null
  }

  return {
    ...product,
    defaultPrice: `${product.defaultPrice}e-2`,
    recurringInterval: product.recurringInterval?.toUpperCase(),
  }
}

// Computed with the report's own functions, so the amount an artist is promised
// is the amount revenueReport later credits them for the same sale.
export const sellingTerms: QueryResolvers['sellingTerms'] = () => ({
  songPrice: PAID_SONG_PRICE,
  artistEarningsPerSong: artistEarnings({
    amount: PAID_SONG_PRICE,
    paymentRail: 'STOREKIT',
  })
    .toDecimalPlaces(2)
    .toString(),
  artistShare: 1 - majrPlatformFeeRate(),
})
