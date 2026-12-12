import { Decimal } from 'decimal.js'

import { UserInputError } from '@redwoodjs/graphql-server'

// Stripe's minimum USD charge. A paid track or post priced below it can never
// be bought: createTransactionPaymentIntent refuses it at the fan's checkout,
// long after the artist set it. Refuse it when the price is set instead.
export const MIN_PAID_PRICE = new Decimal('0.50')

// The price a PAID track or post may carry. Called by createTrack/createPost and
// by updateTrack/updatePost when an edit changes the tier or the price, so a
// title-only edit of an older item is never blocked by these rules.
//
// `price` is whatever the resolver holds: a decimal.js Decimal from the GraphQL
// scalar, a Prisma Decimal from the stored row, or null when there is none.
export const assertSellablePrice = (
  price: { toString(): string } | null | undefined
) => {
  if (price == null) {
    throw new UserInputError('Set a price to sell this item.')
  }

  const value = new Decimal(price.toString())

  if (!value.isFinite() || value.lessThan(MIN_PAID_PRICE)) {
    throw new UserInputError('The price must be at least $0.50.')
  }

  // The column is Decimal(10, 2). Postgres rounds a third decimal away
  // silently, so the fan would pay a price the artist never typed.
  if (value.decimalPlaces() > 2) {
    throw new UserInputError(
      'Use a price in dollars and cents, such as 1.99.'
    )
  }
}
