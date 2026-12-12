import type { Prisma } from '@prisma/client'
import Stripe from 'stripe'
import type {
  QueryResolvers,
  MutationResolvers,
  TransactionRelationResolvers,
} from 'types/graphql'

import {
  context,
  ForbiddenError,
  UserInputError,
} from '@redwoodjs/graphql-server'

import { verifyAppStoreTransaction } from 'src/lib/appStore'
import {
  getAppStoreProductAmounts,
  reportUnmappedProduct,
} from 'src/lib/appStorePricing'
import { hasRole } from 'src/lib/auth'
import { db } from 'src/lib/db'
import { logger } from 'src/lib/logger'
import { getStripe } from 'src/lib/stripe'
import { post } from 'src/services/posts/posts'
import { song } from 'src/services/songs/songs'
import { track } from 'src/services/tracks/tracks'

export const requireAuthorization = (id: string) => {
  if (context.currentUser?.id !== id) {
    throw new ForbiddenError("You can't do that")
  }
}

// Admin-only (SDL: @requireAuth(roles: ["ADMIN"])) and currently has no web or
// iOS caller — bound it anyway so it can never become a whole-table dump.
// Newest-first keeps the useful rows in the window when a consumer appears.
export const adminGetTransactions: QueryResolvers['transactions'] = () => {
  return db.transaction.findMany({
    orderBy: { createdAt: 'desc' },
    take: 1000,
  })
}

export const transaction: QueryResolvers['transaction'] = async ({ id }) => {
  const transaction = await db.transaction.findUnique({
    where: { id },
  })

  requireAuthorization(transaction?.userId)

  return transaction
}

export const createTransaction: MutationResolvers['createTransaction'] =
  async ({ input }) => {
    if (!context.currentUser?.id) {
      throw new ForbiddenError('You must be logged in to do that')
    }

    // A transaction settles exactly one item. Prisma connects every supplied
    // discriminator while the pricing below only reads the first, so allowing
    // more than one would let a buyer connect a cheap song and an expensive post,
    // pay the song price, and have completion grant entitlements for both (and
    // pass the rail guard on either id). Require exactly one.
    const providedContentIds = [
      input.songId,
      input.trackId,
      input.postId,
    ].filter(Boolean)
    if (providedContentIds.length !== 1) {
      throw new UserInputError(
        'A transaction must reference exactly one song, track, or post'
      )
    }

    let _song, _track, _post

    if (input.songId) {
      _song = await song({ id: input.songId })

      if (!_song) {
        throw new UserInputError(`Song with id ${input.songId} doesn't exist`)
      }
    } else if (input.trackId) {
      _track = await track({ id: input.trackId })

      if (!_track) {
        throw new UserInputError(`Track with id ${input.trackId} doesn't exist`)
      }
    } else if (input.postId) {
      _post = await post({ id: input.postId })

      if (!_post) {
        throw new UserInputError(`Post with id ${input.postId} doesn't exist`)
      }
    }

    // Every rail here charges money, and `amount` is non-null on the row, so an
    // item with no current price has nothing to sell. Refusing up front also
    // covers the reuse path below: an artist flipping a track or post from paid
    // to free must not leave an old paid pending row chargeable.
    const currentPrice = _song?.price ?? _track?.price ?? _post?.price

    if (currentPrice == null) {
      throw new UserInputError('This item is not for sale')
    }

    // A transaction's amount is IMMUTABLE once created — we never reprice a
    // pending row in place. So reuse an existing PENDING transaction for this item
    // only if its snapshotted amount still exactly matches the item's current
    // price; otherwise leave the stale row untouched and create a fresh
    // transaction (fresh id, and later a fresh PaymentIntent) at the current
    // price. Matching on `amount` keeps repeated taps at an unchanged price on one
    // row (so a double-tap dedupes) while a repriced item quietly starts over,
    // with no cancel/void coordination and no way for a charge to land against an
    // amount we've since changed. This applies uniformly to StoreKit songs too:
    // an in-flight song purchase's row is never rewritten, so its JWS still
    // matches at completion.
    // (`?? null` forces an explicit IS NULL match on the discriminators that
    // don't apply, so an undefined songId can't drop the filter and return an
    // unrelated pending row.)
    const existingTransaction = await db.transaction.findFirst({
      where: {
        userId: context.currentUser.id,
        status: 'PENDING',
        songId: input.songId ?? null,
        trackId: input.trackId ?? null,
        postId: input.postId ?? null,
        amount: currentPrice,
      },
    })

    if (existingTransaction) {
      return existingTransaction
    }

    return db.transaction.create({
      data: {
        song: input.songId ? { connect: { id: input.songId } } : undefined,
        track: input.trackId ? { connect: { id: input.trackId } } : undefined,
        post: input.postId ? { connect: { id: input.postId } } : undefined,
        amount: currentPrice,
        user: { connect: { id: context.currentUser.id } },
      },
    })
  }

// Stripe works in the currency's minor unit (cents for USD). Amounts are always
// derived from the stored Transaction row, never from client input.
const amountToCents = (amount: unknown) => Math.round(Number(amount) * 100)

// Apple Pay purchases (tracks/posts) settle through Stripe rather than StoreKit,
// because their prices are artist-set and don't map to fixed StoreKit tiers. The
// iOS client asks for a PaymentIntent, confirms it with Apple Pay via the Stripe
// SDK, then calls completeTransaction with the id. The amount is computed here
// (server-side) so the client can never dictate the charge, and the transaction
// id is stamped into metadata so completion can prove the payment belongs to it.
export const createTransactionPaymentIntent: MutationResolvers['createTransactionPaymentIntent'] =
  async ({ transactionId }) => {
    const _transaction = await db.transaction.findUnique({
      where: { id: transactionId },
    })

    if (!_transaction) {
      throw new UserInputError(
        `Transaction with id ${transactionId} doesn't exist`
      )
    }

    requireAuthorization(_transaction.userId)

    if (_transaction.status !== 'PENDING') {
      throw new ForbiddenError('Only pending transactions can be paid')
    }

    // A transaction must map to exactly one item. createTransaction enforces this
    // for new rows, but a legacy/malformed PENDING row carrying more than one
    // content id could still reach here. completeTransaction and the webhook both
    // refuse to GRANT such a row, so opening a charge first would leave the buyer
    // charged with no entitlement. Refuse before creating the PaymentIntent: the
    // server never opens a charge for a transaction that can never legally complete.
    const contentIds = [
      _transaction.songId,
      _transaction.trackId,
      _transaction.postId,
    ].filter(Boolean)
    if (contentIds.length !== 1) {
      throw new UserInputError('Invalid Transaction')
    }

    // Stripe (Apple Pay) settles tracks and posts (arbitrary artist prices) only;
    // songs are fixed-tier StoreKit IAP. Refuse to open a card charge for a song
    // so the content→rail routing — and the fees it determines — can't be swapped.
    if (!_transaction.trackId && !_transaction.postId) {
      throw new UserInputError(
        'Songs are purchased through the App Store, not card payment'
      )
    }

    // `createTransaction` only dedupes PENDING rows, so a member who already
    // completed this purchase gets a fresh PENDING row and — without this — a
    // second charge. Refuse before opening the charge: this is the fast path,
    // the one that answers the buyer instead of taking their money and giving
    // it back.
    const existingEntitlement = await db.entitlement.findFirst({
      where: {
        userId: _transaction.userId,
        deletedAt: null,
        ...(_transaction.trackId
          ? { trackId: _transaction.trackId }
          : { postId: _transaction.postId }),
      },
    })

    if (existingEntitlement) {
      throw new ForbiddenError('You already own this item')
    }

    // Concurrent first purchase. The check above is a read, so two requests for
    // the same item that race before any entitlement exists can both pass it and
    // each open a PaymentIntent — the sequential dedupe cannot see a row that
    // does not exist yet. The database closes it instead: partial unique indexes
    // on live entitlements (migration 20260904120000_entitlement_live_unique)
    // make a second grant impossible, and claimAndGrant routes the violation to
    // refundAndFail, which marks the losing transaction FAILED and
    // refunds its charge. So the worst outcome of the race is one entitlement,
    // one net charge, and a logged incident — never two silent grants.

    // The transaction's amount is immutable, so this mutation is where we re-check
    // it against reality: reload the item's CURRENT price and refuse if the item
    // is no longer for sale or its price no longer matches this transaction's
    // snapshot. That closes the direct-call bypass — a buyer can't hold an old
    // low-price pending row, wait for a price rise, and pay the stale amount here —
    // without ever mutating transaction state. On a mismatch the client starts
    // over: createTransaction will hand back (or create) a row at the new price.
    //
    // `deletedAt: null`, and findFirst rather than findUnique, because content
    // deletion is a soft delete now: the row survives, and so does any PENDING
    // transaction that used to cascade away with it. Without the filter a member
    // holding a pending row could still open a charge for a post the artist has
    // deleted, pay it, and be granted an entitlement to content no read path
    // will ever return.
    const currentPrice = _transaction.trackId
      ? (
          await db.track.findFirst({
            where: { id: _transaction.trackId, deletedAt: null },
            select: { price: true },
          })
        )?.price
      : _transaction.postId
      ? (
          await db.post.findFirst({
            where: { id: _transaction.postId, deletedAt: null },
            select: { price: true },
          })
        )?.price
      : null

    if (currentPrice == null) {
      throw new UserInputError('This item is not for sale')
    }
    if (!currentPrice.equals(_transaction.amount)) {
      throw new UserInputError(
        'This item’s price has changed — please start the purchase again'
      )
    }

    const amount = amountToCents(_transaction.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new UserInputError('Transaction has no payable amount')
    }

    // Stripe's minimum USD charge is $0.50; a lower amount fails intent creation.
    // Reject with an actionable error instead of a raw Stripe failure. New prices
    // are held to the same floor when they are set (src/lib/offer.ts); this still
    // catches items priced before that check existed.
    if (amount < 50) {
      throw new UserInputError(
        'This item’s price is below the $0.50 minimum for card payment.'
      )
    }

    const stripe = getStripe()
    // Idempotency key scoped to the immutable transaction id alone: a double-tap
    // or retry returns the SAME PaymentIntent instead of opening a second
    // chargeable one. Because a transaction's amount never changes, the request
    // parameters behind this key never change either — so Stripe never rejects a
    // reuse, and there's never more than one intent per transaction. A repriced
    // item is a DIFFERENT transaction (different id → different key → its own
    // intent), so no amount or generation needs to be folded into the key.
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount,
        currency: 'usd',
        // Bind the intent to this transaction so completeTransaction can verify
        // the payment belongs to it; keep the buyer for later reconciliation.
        metadata: {
          transactionId: _transaction.id,
          userId: _transaction.userId,
        },
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey: `create-payment-intent:${_transaction.id}` }
    )

    if (!paymentIntent.client_secret) {
      throw new Error(
        'Stripe did not return a client secret for the PaymentIntent'
      )
    }

    // Return both values explicitly. The client confirms Apple Pay with the
    // secret and sends the id back on completeTransaction, which re-verifies it
    // against Stripe regardless. Nothing about the intent is stored on the row —
    // the amount is immutable, so there is no reprice that would need to find and
    // cancel a prior intent.
    return { id: paymentIntent.id, clientSecret: paymentIntent.client_secret }
  }

// Verify an Apple Pay purchase settled through Stripe. Throws (fail closed) unless
// the PaymentIntent has actually succeeded, is bound to THIS transaction, and was
// charged the expected amount/currency — so a client can't complete a transaction
// with someone else's intent, an unpaid intent, or a cheaper one. On success it
// returns the ACTUAL Stripe processing fee (in cents) for this charge, snapshotted
// so reporting uses the real fee rather than an assumed rate; null if Stripe
// didn't expand it (fee not yet available), in which case reporting falls back to
// the configured Stripe rate.
const verifyStripePayment = async ({
  paymentIntentId,
  transactionId,
  expectedAmountCents,
}: {
  paymentIntentId: string
  transactionId: string
  expectedAmountCents: number
}): Promise<number | null> => {
  const stripe = getStripe()

  let paymentIntent: Stripe.PaymentIntent
  try {
    // Expand the charge's balance transaction so we can read the real fee in the
    // same round trip — Stripe reports it on balance_transaction.fee (cents).
    paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, {
      expand: ['latest_charge.balance_transaction'],
    })
  } catch (err) {
    logger.warn(
      `completeTransaction: could not retrieve PaymentIntent ${paymentIntentId}: ${err}`
    )
    throw new UserInputError('Invalid Transaction')
  }

  if (
    paymentIntent.status !== 'succeeded' ||
    paymentIntent.metadata?.transactionId !== transactionId ||
    // `amount` is what we asked Stripe to charge; `amount_received` is what was
    // actually captured. Require BOTH to equal the expected amount, so a
    // partially-captured "succeeded" intent can't unlock content for less than
    // its price. Apple Pay auto-confirm captures in full today, so this is
    // belt-and-suspenders — but it keeps the money check honest if capture ever
    // becomes manual.
    paymentIntent.amount !== expectedAmountCents ||
    paymentIntent.amount_received !== expectedAmountCents ||
    paymentIntent.currency !== 'usd'
  ) {
    logger.warn(
      `completeTransaction: PaymentIntent ${paymentIntentId} failed verification for transaction ${transactionId}`
    )
    throw new UserInputError('Invalid Transaction')
  }

  // Pull out the actual fee when Stripe expanded it. latest_charge and
  // balance_transaction are string ids unless expanded, so guard the types.
  const charge = paymentIntent.latest_charge
  if (charge && typeof charge !== 'string') {
    const balanceTransaction = charge.balance_transaction
    if (balanceTransaction && typeof balanceTransaction !== 'string') {
      return balanceTransaction.fee
    }
  }

  return null
}

export const completeTransaction: MutationResolvers['completeTransaction'] =
  async ({ id, input }) => {
    // Load and authorize first, then short-circuit idempotent replays BEFORE
    // verification. StoreKit replays completeTransaction for a single purchase
    // (the direct success path + the Transaction.updates loop on relaunch), so an
    // already-SUCCESS transaction must return unchanged even when verification is
    // momentarily unavailable (cert/config rotation, an online-check blip) or the
    // product map has since changed — the verified proof and the config-dependent
    // checks below are only needed for the initial grant. A canceled/failed
    // transaction can't be completed.
    const _transaction = await db.transaction.findUnique({ where: { id } })

    if (!_transaction) {
      throw new UserInputError(`Transaction with id ${id} doesn't exist`)
    }

    requireAuthorization(_transaction.userId)

    if (_transaction.status === 'SUCCESS') {
      return _transaction
    }

    if (_transaction.status !== 'PENDING') {
      throw new ForbiddenError('Only pending transactions can be completed')
    }

    // Defense in depth for any legacy row: a transaction must map to exactly one
    // item (createTransaction enforces this now). More than one would over-grant
    // entitlements below and satisfy the rail guard on either id.
    const contentIds = [
      _transaction.songId,
      _transaction.trackId,
      _transaction.postId,
    ].filter(Boolean)
    if (contentIds.length !== 1) {
      throw new UserInputError('Invalid Transaction')
    }

    // Two purchase rails converge here, each carrying its own forgery-proof
    // proof; exactly one must verify or we fail closed. The client-supplied
    // appStoreTransaction blob is never trusted for authorization.
    //   • StoreKit (songs, fixed price tiers): a signed Apple JWS (input.jws).
    //   • Apple Pay via Stripe (tracks/posts, arbitrary artist prices): a Stripe
    //     PaymentIntent id (input.stripePaymentIntentId).
    // The old check only compared a client-supplied appAccountToken to the
    // transaction id — a value the caller already had from createTransaction — so
    // it was forgeable and let any signed-in user mint an entitlement for free
    // (a paywall bypass, now closed).
    //
    // Persist which rail settled the purchase as a FACT on the row (not inferred
    // from content type later), plus the real Stripe fee when we have it, so
    // reporting applies the correct processing fee per transaction.
    let paymentRail: 'STOREKIT' | 'STRIPE'
    let stripeFeeCents: number | null = null
    if (input.jws) {
      // StoreKit IAP settles songs (fixed tiers) only. Reject a track/post trying
      // to complete through StoreKit so a modified client can't reroute content to
      // a different fee rail. (The Stripe branch enforces the mirror image.)
      if (!_transaction.songId) {
        throw new UserInputError('Invalid Transaction')
      }
      paymentRail = 'STOREKIT'
      const verified = await verifyAppStoreTransaction(input.jws)

      if (
        !verified ||
        verified.appAccountToken?.toUpperCase?.() !== id.toUpperCase()
      ) {
        throw new UserInputError('Invalid Transaction')
      }

      // Bind the verified purchase to THIS transaction's content. The
      // appAccountToken only proves which transaction id the buyer targeted, not
      // which product they paid for — so without this a genuine JWS for a cheap
      // product could complete a transaction created for pricier content. Map
      // Apple's trusted productId to the transaction's price tier via
      // APPSTORE_PRODUCT_AMOUNTS (JSON: productId -> amount). Keying on productId
      // is currency-agnostic — it works for non-US storefronts, where Apple
      // reports a localized price/currency. Fail closed if the product isn't
      // mapped or its tier doesn't match the transaction amount. Keep retired
      // productIds mapped until in-flight PENDING purchases settle, so a remap
      // doesn't reject a JWS for a purchase Apple already charged.
      //
      // Three ways this rejects, and only one of them is the buyer's doing.
      // Reading them apart is the point: an unusable map and an unmapped
      // product are our bugs and stop every sale of that tier, so each says so
      // where someone will see it (appStorePricing.ts covers the first).
      const productAmounts = getAppStoreProductAmounts()
      if (!productAmounts) {
        throw new UserInputError('Invalid Transaction')
      }

      const expectedAmount = verified.productId
        ? productAmounts[verified.productId]
        : undefined

      if (expectedAmount == null) {
        // Apple sold a product we have no price for. Ours, not the buyer's, and
        // it stops every sale of that tier — so it is an event, throttled per
        // product inside the reporter (the transaction stays PENDING here, and
        // the client retries an unfinished StoreKit purchase on every launch).
        reportUnmappedProduct(verified.productId)
        throw new UserInputError('Invalid Transaction')
      }

      // The one that is genuinely the caller's: a real JWS for a cheaper
      // product, aimed at a pricier transaction.
      if (expectedAmount !== Number(_transaction.amount)) {
        throw new UserInputError('Invalid Transaction')
      }

      // Sandbox transactions are free. Accepting them on the (sole) production
      // API would write real entitlements from test purchases, so restrict
      // Sandbox grants to an explicit test-user allowlist — everyone else is
      // rejected even when the verifier is configured for Sandbox.
      if (verified.environment === 'Sandbox') {
        const allowedTestUserIds = (
          process.env.APPSTORE_SANDBOX_ALLOWED_USER_IDS ?? ''
        )
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean)

        if (!allowedTestUserIds.includes(_transaction.userId)) {
          throw new UserInputError('Invalid Transaction')
        }
      }
    } else if (input.stripePaymentIntentId) {
      // Mirror of the StoreKit guard: Stripe (Apple Pay) settles tracks/posts only.
      if (!_transaction.trackId && !_transaction.postId) {
        throw new UserInputError('Invalid Transaction')
      }
      paymentRail = 'STRIPE'
      stripeFeeCents = await verifyStripePayment({
        paymentIntentId: input.stripePaymentIntentId,
        // The DB's canonical id, NOT the client-supplied `id`. Postgres compares
        // uuid values case-insensitively so the row lookup succeeds either way,
        // but the intent's metadata was written from this lowercase value while
        // Swift's UUID.uuidString is uppercase — a string compare against the
        // argument would reject a genuine payment and strand the charge.
        transactionId: _transaction.id,
        expectedAmountCents: amountToCents(_transaction.amount),
      })
    } else {
      throw new UserInputError('Invalid Transaction')
    }

    // Kept for storage/audit only — never used for authorization.
    let appStoreTransaction

    try {
      appStoreTransaction = input.appStoreTransaction
        ? JSON.parse(input.appStoreTransaction)
        : undefined
    } catch (e) {
      logger.debug('Invalid appStoreTransaction')
    }

    // NOTE: neither proof catches a refund issued AFTER purchase. The StoreKit
    // JWS's revocationDate only reflects revocations known when Apple signed it,
    // and a Stripe PaymentIntent stays "succeeded" after a later refund. That
    // is handled out of band now: functions/appStoreNotifications (App Store
    // Server Notifications V2) and the charge.refunded / dispute branches in
    // functions/stripe-webhooks both call reconcileRefund below.

    // The payment is real; the question left is whether the thing it bought
    // still exists. An intent opened before the artist deleted the item can be
    // confirmed after, and the StoreKit rail has no creation-time gate at all,
    // so this is the last point where a charge can be stopped from becoming an
    // entitlement to content every read path hides.
    if (!(await contentIsLive(_transaction))) {
      if (paymentRail === 'STRIPE') {
        await refundAndFail(_transaction, {
          paymentRail,
          paymentIntentId: input.stripePaymentIntentId ?? null,
          reason: 'the content was deleted before the charge settled',
        })
        throw new UserInputError(
          'This item is no longer available — your payment has been refunded'
        )
      }

      // StoreKit deliberately still grants. Apple has no developer-initiated
      // refund API, so refusing would take the buyer's money AND give nothing
      // back — and the iOS client leaves an uncompleted StoreKit transaction
      // unfinished, so it would retry into this same refusal on every launch.
      // Granting keeps the purchase recoverable (the entitlement is real if the
      // artist restores the song) and the error log is what gets it refunded in
      // App Store Connect.
      logger.error(
        { module: 'transactions' },
        `granted transaction ${_transaction.id} for user ${_transaction.userId} against deleted content: StoreKit cannot be refunded from here, refund it in App Store Connect`
      )
    }

    try {
      return await claimAndGrant(_transaction, {
        appStoreTransaction,
        paymentRail,
        stripeFeeCents,
      })
    } catch (e) {
      if (e instanceof DuplicateEntitlementError) {
        await refundAndFail(_transaction, {
          paymentRail,
          paymentIntentId: input.stripePaymentIntentId ?? null,
          reason: 'the buyer already owns this item',
        })
        // Reached only once the refund actually went through — a failed refund
        // propagates out of refundAndFail instead, leaving the row
        // PENDING so the webhook's redelivery retries it. The buyer owns the
        // item either way; say so plainly rather than surfacing a constraint
        // error.
        throw new ForbiddenError('You already own this item')
      }
      throw e
    }
  }

// Reconcile a Stripe payment from the payment_intent.succeeded webhook.
//
// The client calls completeTransaction the moment Stripe confirms, which is the
// FAST path — it gets the buyer their entitlement immediately. This is the
// DURABLE one. Stripe redelivers this event until we 2xx, so once a charge lands,
// the entitlement no longer depends on the buyer's app surviving the round trip,
// staying online, or being reinstalled.
//
// Same verification and the same grant as the mutation, deliberately: no second
// definition of what makes a purchase real. The only thing it skips is
// requireAuthorization, because Stripe is the caller and there is no session —
// the intent's own metadata is what binds the payment to the transaction.
export const reconcileStripePayment = async ({
  paymentIntentId,
  transactionId,
}: {
  paymentIntentId: string
  transactionId: string
}) => {
  const _transaction = await db.transaction.findUnique({
    where: { id: transactionId },
  })

  if (!_transaction) {
    logger.warn(
      `stripe webhook: PaymentIntent ${paymentIntentId} names unknown transaction ${transactionId}`
    )
    return
  }

  // Already settled — by the client's completeTransaction, or by an earlier
  // delivery of this same event. Nothing to do.
  if (_transaction.status !== 'PENDING') {
    return
  }

  // Defense in depth mirroring completeTransaction: a transaction must map to
  // exactly one item, or claimAndGrant would connect several and over-grant a
  // single payment. createTransaction enforces this for new rows; guard the
  // webhook path too so the two grant sites agree. Ack + warn (don't throw) so a
  // malformed legacy row can't wedge Stripe into re-delivering the event for days.
  const contentIds = [
    _transaction.songId,
    _transaction.trackId,
    _transaction.postId,
  ].filter(Boolean)
  if (contentIds.length !== 1) {
    logger.warn(
      `stripe webhook: refusing to settle transaction ${transactionId} with ${contentIds.length} content ids`
    )
    return
  }

  // Same rail guard the mutation applies: Stripe settles tracks and posts.
  if (!_transaction.trackId && !_transaction.postId) {
    logger.warn(
      `stripe webhook: refusing to settle non-Stripe content for transaction ${transactionId}`
    )
    return
  }

  const stripeFeeCents = await verifyStripePayment({
    paymentIntentId,
    transactionId: _transaction.id,
    expectedAmountCents: amountToCents(_transaction.amount),
  })

  // Same last-moment liveness check the mutation makes. This rail is always
  // Stripe, so a charge for content deleted mid-flight is always refundable.
  if (!(await contentIsLive(_transaction))) {
    await refundAndFail(_transaction, {
      paymentRail: 'STRIPE',
      paymentIntentId,
      reason: 'the content was deleted before the charge settled',
    })
    logger.warn(
      `stripe webhook: refunded transaction ${transactionId}; its content was deleted before the charge settled`
    )
    return
  }

  try {
    await claimAndGrant(_transaction, {
      paymentRail: 'STRIPE',
      stripeFeeCents,
    })
  } catch (e) {
    if (e instanceof DuplicateEntitlementError) {
      // Ack, but only after the money is back: refundAndFail refunds
      // first and lets a failure propagate, which 500s this webhook so Stripe
      // redelivers and we try again. Acking a failed refund would strand the
      // buyer double-charged, because every later delivery would exit early on
      // the status check. Rethrowing the DUPLICATE itself would be just as bad
      // in the other direction — Stripe would redeliver for days into a
      // constraint that will never yield.
      await refundAndFail(_transaction, {
        paymentRail: 'STRIPE',
        paymentIntentId,
        reason: 'the buyer already owns this item',
      })
      return
    }
    throw e
  }

  logger.info(
    `stripe webhook: reconciled transaction ${transactionId} from PaymentIntent ${paymentIntentId}`
  )
}

// A settled purchase was refunded — by Apple, by Stripe, or by a dispute the
// artist lost. The sale stops counting as revenue and the access goes away.
//
// Neither purchase proof can see this coming. A StoreKit JWS only carries the
// revocations Apple knew about when it signed, and a Stripe PaymentIntent stays
// "succeeded" forever after a refund. A refund only ever arrives as an event,
// which is why this is the single place that applies one and why both rails —
// functions/appStoreNotifications and functions/stripe-webhooks — call it.
//
// Idempotent by state, like every other write on this path: a redelivered event
// finds the row already REFUNDED and does nothing.
export const reconcileRefund = async ({
  transactionId,
  source,
}: {
  transactionId: string
  source: string
}) => {
  const _transaction = await db.transaction.findUnique({
    where: { id: transactionId },
  })

  if (!_transaction) {
    logger.warn(
      `refund (${source}): names unknown transaction ${transactionId}`
    )
    return
  }

  // SUCCESS is the obvious case. PENDING matters just as much: a refund can
  // arrive BEFORE we settle locally — Stripe delivers charge.refunded and
  // payment_intent.succeeded independently, and Apple can refund before the
  // client's completeTransaction lands. Dropping the refund because the row was
  // still PENDING would let the later completion claim PENDING -> SUCCESS and
  // grant access for a charge that has already been reversed. Terminalizing here
  // makes claimAndGrant's status predicate match nothing, so completion refuses.
  //
  // FAILED, CANCELED and an already-REFUNDED row have nothing left to reverse.
  if (_transaction.status !== 'SUCCESS' && _transaction.status !== 'PENDING') {
    return
  }

  await db.$transaction([
    db.transaction.updateMany({
      where: { id: transactionId, status: { in: ['SUCCESS', 'PENDING'] } },
      data: { status: 'REFUNDED' },
    }),
    // Soft delete, not a hard one: the row is the audit trail, and the live-only
    // unique index means revoking this way leaves the buyer free to purchase the
    // item again.
    db.entitlement.updateMany({
      where: { transactionId, deletedAt: null },
      data: { deletedAt: new Date() },
    }),
  ])

  logger.info(
    `refund (${source}): transaction ${transactionId} marked REFUNDED and its entitlement revoked`
  )
}

// The database refused a second live entitlement for the same (buyer, item).
// Thrown out of claimAndGrant's $transaction so the whole claim rolls back and
// the caller settles the charge on its own terms — a mutation answers the buyer,
// a webhook acks Stripe.
export class DuplicateEntitlementError extends Error {}

// Prisma reports a unique-constraint violation as code P2002. Match the code
// rather than `instanceof PrismaClientKnownRequestError` so a test that mocks
// `db` can reproduce the case without constructing a Prisma error class.
const isUniqueViolation = (e: unknown): boolean =>
  typeof e === 'object' &&
  e !== null &&
  (e as { code?: unknown }).code === 'P2002'

// A charge landed for an item the buyer already owns.
//
// The unique index refused the second entitlement, which is the outcome we want
// — one purchase, one grant — but the money is real and someone has to give it
// back.
//
// ORDER MATTERS. The refund goes first and its failures are allowed to
// propagate; the row leaves PENDING only once the money is actually back. Doing
// it the other way round looks tidier and is a trap: terminalizing first makes
// every later delivery of payment_intent.succeeded exit early on the status
// check, so a refund that failed for a transient reason could never be retried
// and the member would stay double-charged until a human read the log. While the
// row is still PENDING, Stripe's redelivery (or the client's retry) comes
// straight back here and tries again — and the idempotency key means a refund
// that did land is never issued twice.
//
// StoreKit has no developer-initiated refund API, so that rail can only
// terminalize and log. Apple's own non-consumable handling makes the race
// nearly unreachable there; the log carries what App Store Connect needs on the
// day it isn't.
const refundAndFail = async (
  transaction: { id: string; userId: string },
  {
    paymentRail,
    paymentIntentId,
    reason,
  }: {
    paymentRail: 'STOREKIT' | 'STRIPE'
    paymentIntentId: string | null
    /** Why the grant was refused, for the log a human will read. */
    reason: string
  }
) => {
  if (paymentRail === 'STRIPE') {
    if (!paymentIntentId) {
      // Both Stripe callers always have the intent id, so this is unreachable
      // by construction. Throw rather than silently marking the row FAILED with
      // the money still taken: leaving it PENDING keeps the retry path open.
      throw new Error(
        `unsettleable charge: transaction ${transaction.id} is on the Stripe rail with no PaymentIntent to refund (${reason})`
      )
    }

    await getStripe().refunds.create(
      { payment_intent: paymentIntentId },
      // Keyed to the TRANSACTION, not the reason, so a row can only ever be
      // refunded once no matter which path reaches here or how often it retries.
      { idempotencyKey: `refund-${transaction.id}` }
    )
  }

  // Only now. Claim while still PENDING so this never overwrites a SUCCESS
  // written by the completion that won the race.
  await db.transaction.updateMany({
    where: { id: transaction.id, status: 'PENDING' },
    data: { status: 'FAILED' },
  })

  logger.error(
    { module: 'transactions' },
    `refused to grant transaction ${transaction.id} for user ${
      transaction.userId
    } (${paymentRail}): ${reason}${
      paymentRail === 'STRIPE'
        ? '; the charge was refunded'
        : ' — refund it in App Store Connect'
    }`
  )
}

// Is the item this transaction pays for still live?
//
// Deletion is a soft delete now, so a PENDING transaction survives it — the row
// that used to cascade away stays, and its charge can still settle. The price
// reload in createTransactionPaymentIntent stops a NEW charge opening for
// deleted content, but an intent opened a minute earlier is already out there,
// and the StoreKit rail has no equivalent gate at all. This is the check at the
// only moment that closes the window: the instant before the grant.
const contentIsLive = async (transaction: {
  songId: string | null
  trackId: string | null
  postId: string | null
}): Promise<boolean> => {
  if (transaction.songId) {
    return !!(await db.song.findFirst({
      where: { id: transaction.songId, deletedAt: null },
      select: { id: true },
    }))
  }
  if (transaction.trackId) {
    return !!(await db.track.findFirst({
      where: { id: transaction.trackId, deletedAt: null },
      select: { id: true },
    }))
  }
  if (transaction.postId) {
    return !!(await db.post.findFirst({
      where: { id: transaction.postId, deletedAt: null },
      select: { id: true },
    }))
  }

  // No content id at all. The callers already refuse such a row before getting
  // here, so treat it as not grantable rather than silently true.
  return false
}

// Atomically claim the PENDING -> SUCCESS transition so two concurrent
// completions can't both mint an entitlement. `updateMany` with a status
// predicate is a single conditional write; only the caller that flips the row
// proceeds to grant, and the flip + grant commit as one DB transaction. This is
// the ONLY place an entitlement is minted for a purchase — the client mutation
// and the Stripe webhook both land here.
const claimAndGrant = async (
  transaction: {
    id: string
    userId: string
    songId: string | null
    trackId: string | null
    postId: string | null
  },
  data: {
    appStoreTransaction?: Prisma.InputJsonValue
    paymentRail: 'STOREKIT' | 'STRIPE'
    stripeFeeCents: number | null
  }
) => {
  const id = transaction.id

  return db.$transaction(async (tx) => {
    const claimed = await tx.transaction.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: 'SUCCESS',
        appStoreTransaction: data.appStoreTransaction,
        paymentRail: data.paymentRail,
        stripeFeeCents: data.stripeFeeCents,
      },
    })

    if (claimed.count === 0) {
      const current = await tx.transaction.findUnique({ where: { id } })
      if (current && current.status === 'SUCCESS') return current
      throw new ForbiddenError('Only pending transactions can be completed')
    }

    try {
      await tx.entitlement.create({
        data: {
          transaction: { connect: { id } },
          user: { connect: { id: transaction.userId } },
          song: transaction.songId
            ? { connect: { id: transaction.songId } }
            : undefined,
          track: transaction.trackId
            ? { connect: { id: transaction.trackId } }
            : undefined,
          post: transaction.postId
            ? { connect: { id: transaction.postId } }
            : undefined,
        },
      })
    } catch (e) {
      if (isUniqueViolation(e)) {
        // The buyer already holds a live entitlement for this item, granted by a
        // different transaction. Throwing rolls the whole $transaction back —
        // the PENDING -> SUCCESS flip included — so the row is left exactly as
        // it was and the caller decides what to do about the charge.
        throw new DuplicateEntitlementError(
          `transaction ${id} would duplicate a live entitlement`
        )
      }
      throw e
    }

    return tx.transaction.findUniqueOrThrow({ where: { id } })
  })
}

export const Transaction: TransactionRelationResolvers = {
  // The buyer's identity and the raw App Store record go only to the buyer and
  // to an admin. An artist sees its sales in revenueReport, not who bought.
  user: (_obj, { root }) => {
    if (!hasRole('ADMIN') && context.currentUser?.id !== root?.userId) {
      throw new ForbiddenError("You don't have permission to do that")
    }
    return db.transaction.findUnique({ where: { id: root?.id } }).user()
  },
  appStoreTransaction: (_obj, { root }) => {
    if (!hasRole('ADMIN') && context.currentUser?.id !== root?.userId) {
      return null
    }
    return (root?.appStoreTransaction ?? null) as Prisma.JsonObject | null
  },
  song: (_obj, { root }) => {
    return db.transaction.findUnique({ where: { id: root?.id } }).song()
  },
  track: (_obj, { root }) => {
    return db.transaction.findUnique({ where: { id: root?.id } }).track()
  },
  post: (_obj, { root }) => {
    return db.transaction.findUnique({ where: { id: root?.id } }).post()
  },
}
