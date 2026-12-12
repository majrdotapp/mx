import { verifyAppStoreTransaction } from 'src/lib/appStore'
import { db } from 'src/lib/db'
import { getStripe } from 'src/lib/stripe'

import {
  createTransaction,
  createTransactionPaymentIntent,
  completeTransaction,
  reconcileRefund,
  reconcileStripePayment,
  Transaction,
} from './transactions'
import type { StandardScenario } from './transactions.scenarios'

// The Apple JWS verifier is exercised in appStore's own right; here we mock it
// so these tests cover completeTransaction's authorization, granting, and
// idempotency independently of real StoreKit payloads.
jest.mock('src/lib/appStore', () => ({
  verifyAppStoreTransaction: jest.fn(),
}))

// Stripe is mocked so the Apple Pay rail can be tested without a live Stripe
// account or network — the tests drive paymentIntents.create/retrieve directly.
jest.mock('src/lib/stripe', () => ({
  getStripe: jest.fn(),
}))

const mockVerify = verifyAppStoreTransaction as jest.MockedFunction<
  typeof verifyAppStoreTransaction
>

const mockGetStripe = getStripe as jest.MockedFunction<typeof getStripe>

const stripeMock = {
  paymentIntents: {
    create: jest.fn(),
    retrieve: jest.fn(),
  },
  refunds: {
    create: jest.fn(),
  },
}

// A succeeded PaymentIntent bound to the given transaction for the right
// amount/currency — the happy path the Apple Pay rail verifies. Pass overrides
// to simulate an unpaid, mis-bound, or underpaid intent.
const succeededPaymentIntentFor = (
  txn: { id: string; amount: unknown },
  overrides: Record<string, unknown> = {}
) => {
  const amountCents = Math.round(Number(txn.amount) * 100)
  return {
    id: 'pi_test_123',
    status: 'succeeded',
    metadata: { transactionId: txn.id },
    // `amount` is the intended charge; `amount_received` is what was actually
    // captured. The happy path has them equal — override amount_received to
    // simulate a partial capture.
    amount: amountCents,
    amount_received: amountCents,
    currency: 'usd',
    client_secret: 'pi_test_123_secret',
    ...overrides,
  }
}

// A valid verified payload for scenario.transaction.two: matching token, a test
// product id, and Production environment.
const verifiedPurchaseFor = (scenario: StandardScenario) => ({
  appAccountToken: scenario.transaction.two.id,
  productId: 'test.product',
  environment: 'Production',
})

// Maps the test product to scenario.transaction.two's amount so the productId
// tier check passes; tests that omit this fail closed (product not mapped).
const allowTestProduct = (scenario: StandardScenario) => {
  process.env.APPSTORE_PRODUCT_AMOUNTS = JSON.stringify({
    'test.product': String(scenario.transaction.two.amount),
  })
}

// mockCurrentUser expects the app's CurrentUser; these tests only rely on the id.
const asCurrentUser = (id: string) =>
  ({ id } as Parameters<typeof mockCurrentUser>[0])

describe('transactions', () => {
  beforeEach(() => {
    mockVerify.mockReset()
    stripeMock.paymentIntents.create.mockReset()
    stripeMock.paymentIntents.retrieve.mockReset()
    stripeMock.refunds.create.mockReset()
    mockGetStripe.mockReturnValue(
      stripeMock as unknown as ReturnType<typeof getStripe>
    )
    delete process.env.APPSTORE_PRODUCT_AMOUNTS
    delete process.env.APPSTORE_SANDBOX_ALLOWED_USER_IDS
  })

  describe('createTransaction', () => {
    scenario(
      'throws if the user is not logged in',
      async (scenario: StandardScenario) => {
        mockCurrentUser(undefined)
        await expect(
          createTransaction({
            input: { songId: scenario.transaction.two.songId },
          })
        ).rejects.toThrow('You must be logged in to do that')
      }
    )

    scenario(
      'returns a pending transaction priced from the song',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        const result = await createTransaction({
          input: { songId: scenario.transaction.two.songId },
        })

        expect(result.userId).toEqual(scenario.transaction.two.user.id)
        expect(Number(result.amount)).toEqual(
          Number(scenario.transaction.two.song.price)
        )
        expect(result.status).toEqual('PENDING')
      }
    )

    scenario(
      'rejects an input that references more than one item',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        // A cheap song + an expensive post in one input must be refused, not
        // priced at the song and granted for both (the paywall-bypass case).
        await expect(
          createTransaction({
            input: {
              songId: scenario.transaction.two.songId,
              postId: scenario.transaction.three.postId,
            },
          })
        ).rejects.toThrow('exactly one')

        // The guard throws before any write, so no row combining discriminators
        // (the bug's signature) should exist. Seeded scenario rows each set only
        // one, so this matches only a row the bug would have created.
        const multiId = await db.transaction.findFirst({
          where: { songId: { not: null }, postId: { not: null } },
        })
        expect(multiId).toBeNull()
      }
    )

    scenario(
      'refuses an item that no longer has a price',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        const postId = scenario.transaction.three.postId

        // The artist makes the post free. The old paid pending row must not stay
        // chargeable.
        await db.post.update({
          where: { id: postId },
          data: { price: null },
        })

        await expect(createTransaction({ input: { postId } })).rejects.toThrow(
          'not for sale'
        )
      }
    )

    scenario(
      'reuses the pending transaction when the price is unchanged',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        const postId = scenario.transaction.three.postId

        // Same item at the same current price → hand back the existing pending
        // row, never a duplicate.
        const result = await createTransaction({ input: { postId } })

        expect(result.id).toEqual(scenario.transaction.three.id)
      }
    )

    scenario(
      'creates a fresh transaction when the price changed (never reprices in place)',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        const postId = scenario.transaction.three.postId

        // The artist raises the price while an old pending row is still open.
        // Amount is immutable, so rather than reprice that row we start a fresh
        // transaction at the current price and leave the old row untouched.
        await db.post.update({ where: { id: postId }, data: { price: 9.99 } })

        const result = await createTransaction({ input: { postId } })

        expect(result.id).not.toEqual(scenario.transaction.three.id)
        expect(Number(result.amount)).toEqual(9.99)

        const old = await db.transaction.findUnique({
          where: { id: scenario.transaction.three.id },
        })
        expect(Number(old?.amount)).toEqual(
          Number(scenario.transaction.three.amount)
        )
      }
    )
  })

  describe('createTransactionPaymentIntent', () => {
    scenario(
      'only the buyer can create a payment intent',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser('someone-else'))

        await expect(
          createTransactionPaymentIntent({
            transactionId: scenario.transaction.two.id,
          })
        ).rejects.toThrow("You can't do that")

        expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled()
      }
    )

    scenario(
      'creates a Stripe PaymentIntent for the transaction amount',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        stripeMock.paymentIntents.create.mockResolvedValue({
          id: 'pi_test_123',
          client_secret: 'pi_test_123_secret',
        })

        const result = await createTransactionPaymentIntent({
          transactionId: scenario.transaction.three.id,
        })

        // Id and secret are returned explicitly — the client never parses one
        // out of the other.
        expect(result).toEqual({
          id: 'pi_test_123',
          clientSecret: 'pi_test_123_secret',
        })
        // Amount is computed server-side from the stored row, never the client.
        expect(stripeMock.paymentIntents.create).toHaveBeenCalledWith(
          expect.objectContaining({
            amount: Math.round(Number(scenario.transaction.three.amount) * 100),
            currency: 'usd',
            metadata: expect.objectContaining({
              transactionId: scenario.transaction.three.id,
            }),
          }),
          // Idempotency key scoped to the immutable transaction id alone — a
          // double-tap returns the same intent; a repriced item is a different
          // transaction, so no amount/generation belongs in the key.
          expect.objectContaining({
            idempotencyKey: `create-payment-intent:${scenario.transaction.three.id}`,
          })
        )
      }
    )

    scenario(
      'refuses to charge for content the member already owns',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        // A completed purchase already granted this post. createTransaction only
        // dedupes PENDING rows, so a stale client can arrive here with a fresh
        // one — opening a second charge for content they own.
        await db.entitlement.create({
          data: {
            user: { connect: { id: scenario.transaction.three.userId } },
            post: { connect: { id: scenario.transaction.three.postId } },
          },
        })

        await expect(
          createTransactionPaymentIntent({
            transactionId: scenario.transaction.three.id,
          })
        ).rejects.toThrow('already own')

        expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled()
      }
    )

    scenario(
      'refuses when the item price no longer matches the transaction',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        // The buyer holds a low-price pending row and the artist raised the price.
        // The transaction amount is immutable, so this mutation must refuse rather
        // than charge the stale amount — the client has to start a fresh purchase.
        await db.post.update({
          where: { id: scenario.transaction.three.postId },
          data: { price: 9.99 },
        })

        await expect(
          createTransactionPaymentIntent({
            transactionId: scenario.transaction.three.id,
          })
        ).rejects.toThrow('price has changed')

        expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled()
      }
    )

    scenario(
      'refuses when the item is no longer for sale',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        // Item flipped to free after the pending row was created.
        await db.post.update({
          where: { id: scenario.transaction.three.postId },
          data: { price: null },
        })

        await expect(
          createTransactionPaymentIntent({
            transactionId: scenario.transaction.three.id,
          })
        ).rejects.toThrow('not for sale')

        expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled()
      }
    )

    scenario(
      'refuses a card charge for a song (StoreKit-only content)',
      async (scenario: StandardScenario) => {
        // transaction.two is a song; songs settle through StoreKit, never Stripe.
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))

        await expect(
          createTransactionPaymentIntent({
            transactionId: scenario.transaction.two.id,
          })
        ).rejects.toThrow('App Store')

        expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled()
      }
    )

    scenario(
      'refuses to open a charge for a malformed multi-content row',
      async (scenario: StandardScenario) => {
        // createTransaction forbids multi-content rows now, so forge one directly.
        // Such a row can never legally complete (completeTransaction and the webhook
        // both refuse to grant it), so the server must not open a charge for it —
        // otherwise the buyer is charged with no entitlement.
        const malformed = await db.transaction.create({
          data: {
            amount: scenario.transaction.three.amount,
            status: 'PENDING',
            user: { connect: { id: scenario.transaction.three.userId } },
            song: { connect: { id: scenario.transaction.two.songId } },
            post: { connect: { id: scenario.transaction.three.postId } },
          },
        })
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))

        await expect(
          createTransactionPaymentIntent({ transactionId: malformed.id })
        ).rejects.toThrow('Invalid Transaction')

        expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled()
      }
    )

    scenario(
      'rejects a price below the Stripe minimum',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        // Below Stripe's $0.50 USD floor — intent creation must be refused. Set
        // both the item price and the row so the current-price check passes and we
        // reach the minimum guard.
        await db.post.update({
          where: { id: scenario.transaction.three.postId },
          data: { price: 0.25 },
        })
        await db.transaction.update({
          where: { id: scenario.transaction.three.id },
          data: { amount: 0.25 },
        })

        await expect(
          createTransactionPaymentIntent({
            transactionId: scenario.transaction.three.id,
          })
        ).rejects.toThrow('minimum')

        expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled()
      }
    )

    // Content deletion is a soft delete now, so a PENDING transaction survives
    // it instead of cascading away. Nothing should open a charge for something
    // no read path will ever return again.
    scenario(
      'refuses to open a charge for content that has been deleted',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))

        await db.post.update({
          where: { id: scenario.transaction.three.postId },
          data: { deletedAt: new Date() },
        })

        await expect(
          createTransactionPaymentIntent({
            transactionId: scenario.transaction.three.id,
          })
        ).rejects.toThrow('not for sale')

        expect(stripeMock.paymentIntents.create).not.toHaveBeenCalled()
      }
    )
  })

  describe('completeTransaction', () => {
    scenario(
      'rejects when the transaction cannot be verified with Apple',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        // Forged / absent / unverifiable jws — fail closed.
        mockVerify.mockResolvedValue(null)

        await expect(
          completeTransaction({
            id: scenario.transaction.two.id,
            input: { jws: 'forged' },
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.two.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )

    scenario(
      'rejects when the verified token does not match the transaction',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        mockVerify.mockResolvedValue({ appAccountToken: 'not-the-id' })

        await expect(
          completeTransaction({
            id: scenario.transaction.two.id,
            input: { jws: 'x' },
          })
        ).rejects.toThrow('Invalid Transaction')
      }
    )

    scenario(
      'only the buyer can complete their transaction',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser('someone-else'))
        mockVerify.mockResolvedValue(verifiedPurchaseFor(scenario))

        await expect(
          completeTransaction({
            id: scenario.transaction.two.id,
            input: { jws: 'x' },
          })
        ).rejects.toThrow("You can't do that")
      }
    )

    scenario(
      'grants an entitlement on a verified purchase',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        allowTestProduct(scenario)
        mockVerify.mockResolvedValue(verifiedPurchaseFor(scenario))

        const result = await completeTransaction({
          id: scenario.transaction.two.id,
          input: { jws: 'valid' },
        })

        expect(result.status).toEqual('SUCCESS')
        // The rail is persisted as a server-only fact on the row (not exposed via
        // GraphQL); a StoreKit grant carries no Stripe fee.
        const row = await db.transaction.findUnique({
          where: { id: scenario.transaction.two.id },
        })
        expect(row?.paymentRail).toEqual('STOREKIT')
        expect(row?.stripeFeeCents).toBeNull()
        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.two.id },
        })
        expect(entitlements).toHaveLength(1)
        expect(entitlements[0].songId).toEqual(scenario.transaction.two.songId)
      }
    )

    scenario(
      'is idempotent — replaying does not grant twice',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        allowTestProduct(scenario)
        mockVerify.mockResolvedValue(verifiedPurchaseFor(scenario))

        await completeTransaction({
          id: scenario.transaction.two.id,
          input: { jws: 'valid' },
        })
        const second = await completeTransaction({
          id: scenario.transaction.two.id,
          input: { jws: 'valid' },
        })

        expect(second.status).toEqual('SUCCESS')
        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.two.id },
        })
        expect(entitlements).toHaveLength(1)
      }
    )

    scenario(
      'returns an already-completed transaction on replay even if the product map changed',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        allowTestProduct(scenario)
        mockVerify.mockResolvedValue(verifiedPurchaseFor(scenario))

        await completeTransaction({
          id: scenario.transaction.two.id,
          input: { jws: 'valid' },
        })

        // Product removed / tier map changed after the grant; a StoreKit replay
        // must still succeed (idempotency), not fail the product check.
        delete process.env.APPSTORE_PRODUCT_AMOUNTS
        const replay = await completeTransaction({
          id: scenario.transaction.two.id,
          input: { jws: 'valid' },
        })

        expect(replay.status).toEqual('SUCCESS')
        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.two.id },
        })
        expect(entitlements).toHaveLength(1)
      }
    )

    scenario(
      'returns an already-completed transaction on replay even when verification is unavailable',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        allowTestProduct(scenario)
        mockVerify.mockResolvedValue(verifiedPurchaseFor(scenario))

        await completeTransaction({
          id: scenario.transaction.two.id,
          input: { jws: 'valid' },
        })

        // Verification momentarily unavailable (e.g. cert/config rotation); an
        // idempotent replay of the completed purchase must still succeed.
        mockVerify.mockResolvedValue(null)
        const replay = await completeTransaction({
          id: scenario.transaction.two.id,
          input: { jws: 'valid' },
        })

        expect(replay.status).toEqual('SUCCESS')
      }
    )

    scenario(
      'rejects when the product tier is cheaper than the transaction',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        // A genuine JWS for a cheaper product must not complete this pricier txn.
        process.env.APPSTORE_PRODUCT_AMOUNTS = JSON.stringify({
          'test.product': '0.01',
        })
        mockVerify.mockResolvedValue(verifiedPurchaseFor(scenario))

        await expect(
          completeTransaction({
            id: scenario.transaction.two.id,
            input: { jws: 'valid-but-cheaper' },
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.two.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )

    scenario(
      'rejects a sandbox transaction from a non-allowlisted user',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        allowTestProduct(scenario)
        mockVerify.mockResolvedValue({
          ...verifiedPurchaseFor(scenario),
          environment: 'Sandbox',
        })

        await expect(
          completeTransaction({
            id: scenario.transaction.two.id,
            input: { jws: 'sandbox' },
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.two.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )
  })

  describe('completeTransaction — Apple Pay / Stripe rail', () => {
    scenario(
      'grants an entitlement on a verified Stripe payment and records the rail + real fee',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        // Stripe returns the actual fee on the expanded balance transaction; it
        // must be snapshotted so reporting uses the real fee, not an assumed rate.
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three, {
            latest_charge: { balance_transaction: { fee: 62 } },
          })
        )

        const result = await completeTransaction({
          id: scenario.transaction.three.id,
          input: { stripePaymentIntentId: 'pi_test_123' },
        })

        expect(result.status).toEqual('SUCCESS')
        // Rail + real fee are persisted as server-only facts on the row.
        const row = await db.transaction.findUnique({
          where: { id: scenario.transaction.three.id },
        })
        expect(row?.paymentRail).toEqual('STRIPE')
        expect(row?.stripeFeeCents).toEqual(62)
        // The fee is read from the expanded charge, so we must ask Stripe to expand it.
        expect(stripeMock.paymentIntents.retrieve).toHaveBeenCalledWith(
          'pi_test_123',
          expect.objectContaining({
            expand: expect.arrayContaining([
              'latest_charge.balance_transaction',
            ]),
          })
        )
        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(1)
      }
    )

    // The iOS client sends this mutation with retrying enabled, because the buyer
    // has already been charged by the time it runs. That is only safe if a replay
    // is inert.
    scenario(
      'is idempotent — replaying a Stripe completion does not grant twice',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three, {
            latest_charge: { balance_transaction: { fee: 62 } },
          })
        )

        const first = await completeTransaction({
          id: scenario.transaction.three.id,
          input: { stripePaymentIntentId: 'pi_test_123' },
        })
        const second = await completeTransaction({
          id: scenario.transaction.three.id,
          input: { stripePaymentIntentId: 'pi_test_123' },
        })

        expect(first.status).toEqual('SUCCESS')
        expect(second.status).toEqual('SUCCESS')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(1)

        // The fee is snapshotted once, by the call that actually claimed the row.
        const row = await db.transaction.findUnique({
          where: { id: scenario.transaction.three.id },
        })
        expect(row?.stripeFeeCents).toEqual(62)

        // The replay short-circuits before the rail runs, so it doesn't even go
        // back to Stripe.
        expect(stripeMock.paymentIntents.retrieve).toHaveBeenCalledTimes(1)
      }
    )

    scenario(
      'records the STRIPE rail with a null fee when Stripe did not expand it',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        // No expanded charge (fee unavailable) — the grant still succeeds and the
        // rail is recorded; reporting falls back to the configured Stripe rate.
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three)
        )

        const result = await completeTransaction({
          id: scenario.transaction.three.id,
          input: { stripePaymentIntentId: 'pi_test_123' },
        })

        expect(result.status).toEqual('SUCCESS')
        const row = await db.transaction.findUnique({
          where: { id: scenario.transaction.three.id },
        })
        expect(row?.paymentRail).toEqual('STRIPE')
        expect(row?.stripeFeeCents).toBeNull()
      }
    )

    scenario(
      'verifies an uppercase transaction UUID from the client',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three)
        )

        // Swift's UUID.uuidString is uppercase. Postgres matches the uuid column
        // either way, but the intent's metadata holds Prisma's lowercase id — so
        // verifying against the raw argument would reject a genuine payment and
        // strand the charge.
        const result = await completeTransaction({
          id: scenario.transaction.three.id.toUpperCase(),
          input: { stripePaymentIntentId: 'pi_test_123' },
        })

        expect(result.status).toEqual('SUCCESS')
      }
    )

    scenario(
      'rejects when the PaymentIntent has not succeeded',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three, {
            status: 'requires_payment_method',
          })
        )

        await expect(
          completeTransaction({
            id: scenario.transaction.three.id,
            input: { stripePaymentIntentId: 'pi_test_123' },
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )

    scenario(
      'rejects a PaymentIntent bound to a different transaction',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three, {
            metadata: { transactionId: 'a-different-transaction' },
          })
        )

        await expect(
          completeTransaction({
            id: scenario.transaction.three.id,
            input: { stripePaymentIntentId: 'pi_test_123' },
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )

    scenario(
      'rejects when the PaymentIntent amount is less than the transaction',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three, { amount: 1 })
        )

        await expect(
          completeTransaction({
            id: scenario.transaction.three.id,
            input: { stripePaymentIntentId: 'pi_test_123' },
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )

    scenario(
      'rejects a partially-captured intent (amount_received below the charge)',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        // Intent reports "succeeded" with the correct intended `amount`, but only
        // a fraction was actually captured. Verifying against `amount` alone would
        // grant the entitlement for an under-collected payment.
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three, {
            amount_received: 1,
          })
        )

        await expect(
          completeTransaction({
            id: scenario.transaction.three.id,
            input: { stripePaymentIntentId: 'pi_test_123' },
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )

    scenario(
      'rejects a song settled through Stripe (rail must match content)',
      async (scenario: StandardScenario) => {
        // transaction.two is a song; songs settle through StoreKit, so a Stripe
        // PaymentIntent must not be accepted even if it otherwise verifies.
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.two)
        )

        await expect(
          completeTransaction({
            id: scenario.transaction.two.id,
            input: { stripePaymentIntentId: 'pi_test_123' },
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.two.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )

    scenario(
      'rejects a track/post settled through StoreKit (rail must match content)',
      async (scenario: StandardScenario) => {
        // transaction.three is a post; posts settle through Stripe. Arrange a JWS
        // that would otherwise verify AND match the price tier, so the rejection
        // can only come from the content→rail guard, which runs before verify.
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        mockVerify.mockResolvedValue({
          appAccountToken: scenario.transaction.three.id,
          productId: 'test.product',
          environment: 'Production',
        })
        process.env.APPSTORE_PRODUCT_AMOUNTS = JSON.stringify({
          'test.product': String(scenario.transaction.three.amount),
        })

        await expect(
          completeTransaction({
            id: scenario.transaction.three.id,
            input: { jws: 'valid' },
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )

    scenario(
      'fails closed when neither a jws nor a Stripe PaymentIntent is provided',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))

        await expect(
          completeTransaction({
            id: scenario.transaction.three.id,
            input: {},
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )
  })

  // The durability path. The client's completeTransaction is the fast path; this
  // is what makes entitlement independent of the buyer's app surviving.
  describe('reconcileStripePayment (webhook)', () => {
    scenario(
      'grants the entitlement the client never completed',
      async (scenario: StandardScenario) => {
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three, {
            latest_charge: { balance_transaction: { fee: 62 } },
          })
        )

        // No mockCurrentUser: Stripe is the caller, there is no session. The
        // intent's metadata is what binds the payment to the transaction.
        await reconcileStripePayment({
          paymentIntentId: 'pi_test_123',
          transactionId: scenario.transaction.three.id,
        })

        const row = await db.transaction.findUnique({
          where: { id: scenario.transaction.three.id },
        })
        expect(row?.status).toEqual('SUCCESS')
        expect(row?.paymentRail).toEqual('STRIPE')
        expect(row?.stripeFeeCents).toEqual(62)

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(1)
      }
    )

    scenario(
      'is inert once the client already completed the transaction',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three)
        )

        await completeTransaction({
          id: scenario.transaction.three.id,
          input: { stripePaymentIntentId: 'pi_test_123' },
        })

        // Stripe redelivers until we 2xx, so this runs against a settled row.
        await reconcileStripePayment({
          paymentIntentId: 'pi_test_123',
          transactionId: scenario.transaction.three.id,
        })

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(1)
      }
    )

    scenario('grants nothing for an unknown transaction', async () => {
      await reconcileStripePayment({
        paymentIntentId: 'pi_test_123',
        transactionId: '00000000-0000-0000-0000-000000000000',
      })

      // Unknown ids are logged and dropped, not thrown — a throw would make
      // Stripe retry an event that can never succeed.
      expect(stripeMock.paymentIntents.retrieve).not.toHaveBeenCalled()
    })

    scenario(
      'refuses to settle content that does not belong to the Stripe rail',
      async (scenario: StandardScenario) => {
        // transaction.two is a song — StoreKit content.
        await reconcileStripePayment({
          paymentIntentId: 'pi_test_123',
          transactionId: scenario.transaction.two.id,
        })

        const row = await db.transaction.findUnique({
          where: { id: scenario.transaction.two.id },
        })
        expect(row?.status).toEqual('PENDING')
        expect(stripeMock.paymentIntents.retrieve).not.toHaveBeenCalled()
      }
    )

    scenario(
      'refuses a malformed row that carries more than one content id',
      async (scenario: StandardScenario) => {
        // createTransaction forbids multi-content rows now, so forge one directly
        // to exercise the webhook's defense-in-depth guard: one payment must never
        // mint an entitlement spanning several items.
        const malformed = await db.transaction.create({
          data: {
            amount: scenario.transaction.three.amount,
            status: 'PENDING',
            user: { connect: { id: scenario.transaction.three.userId } },
            song: { connect: { id: scenario.transaction.two.songId } },
            post: { connect: { id: scenario.transaction.three.postId } },
          },
        })

        await reconcileStripePayment({
          paymentIntentId: 'pi_test_123',
          transactionId: malformed.id,
        })

        // Refused before touching Stripe; nothing granted, row left untouched.
        const row = await db.transaction.findUnique({
          where: { id: malformed.id },
        })
        expect(row?.status).toEqual('PENDING')
        expect(stripeMock.paymentIntents.retrieve).not.toHaveBeenCalled()
        const entitlements = await db.entitlement.findMany({
          where: { transactionId: malformed.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )

    scenario(
      'fails closed when the PaymentIntent has not succeeded',
      async (scenario: StandardScenario) => {
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three, {
            status: 'requires_payment_method',
          })
        )

        await expect(
          reconcileStripePayment({
            paymentIntentId: 'pi_test_123',
            transactionId: scenario.transaction.three.id,
          })
        ).rejects.toThrow('Invalid Transaction')

        const entitlements = await db.entitlement.findMany({
          where: { transactionId: scenario.transaction.three.id },
        })
        expect(entitlements).toHaveLength(0)
      }
    )
  })

  describe('duplicate purchase', () => {
    // The test database is built by `prisma db push` from schema.prisma, and
    // Prisma cannot express a partial unique index — so the constraint that
    // migration 20260904120000_entitlement_live_unique adds in production does
    // not exist here unless we add it. Recreate it verbatim, so this exercises
    // the real mechanism (the database refusing the second grant) rather than a
    // mock of it.
    beforeAll(async () => {
      await db.$executeRawUnsafe(
        `CREATE UNIQUE INDEX IF NOT EXISTS "entitlement_user_post_live_key"
             ON "entitlement" ("user_id", "post_id")
          WHERE "deleted_at" IS NULL AND "post_id" IS NOT NULL`
      )
    })

    // And drop it again. Redwood's scenario teardown truncates rows, not
    // indexes, so without this the constraint outlives this file in the worker's
    // database — and a later test that legitimately seeds two live entitlements
    // for one (user, post), a shape schema.prisma allows because it cannot
    // express a partial index, fails with P2002 for a reason nothing in that
    // file mentions.
    afterAll(async () => {
      await db.$executeRawUnsafe(
        `DROP INDEX IF EXISTS "entitlement_user_post_live_key"`
      )
    })

    // Two first purchases of the same item can race past the ownership check in
    // createTransactionPaymentIntent — it is a read, and neither sees a row that
    // does not exist yet. Both charges land. What must never happen is two
    // entitlements for one item, or a duplicate charge sitting in revenue as if
    // it were a sale.
    scenario(
      'grants once, fails the losing transaction, and refunds its charge',
      async (scenario: StandardScenario) => {
        const winner = scenario.transaction.three
        mockCurrentUser(asCurrentUser(winner.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(winner)
        )

        await completeTransaction({
          id: winner.id,
          input: { stripePaymentIntentId: 'pi_test_123' },
        })

        // The second row the race produces: same buyer, same item, its own
        // charge.
        const loser = await db.transaction.create({
          data: {
            userId: winner.userId,
            postId: winner.postId,
            amount: winner.amount,
            status: 'PENDING',
          },
        })
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(loser, { id: 'pi_test_456' })
        )

        await expect(
          completeTransaction({
            id: loser.id,
            input: { stripePaymentIntentId: 'pi_test_456' },
          })
        ).rejects.toThrow('You already own this item')

        // One item, one entitlement.
        const entitlements = await db.entitlement.findMany({
          where: {
            userId: winner.userId,
            postId: winner.postId,
            deletedAt: null,
          },
        })
        expect(entitlements).toHaveLength(1)
        expect(entitlements[0].transactionId).toEqual(winner.id)

        // The losing row is not a sale — revenueReport counts SUCCESS only.
        const loserRow = await db.transaction.findUnique({
          where: { id: loser.id },
        })
        expect(loserRow?.status).toEqual('FAILED')

        // And the buyer gets their money back without anyone filing a ticket.
        expect(stripeMock.refunds.create).toHaveBeenCalledWith(
          { payment_intent: 'pi_test_456' },
          expect.objectContaining({
            idempotencyKey: `refund-${loser.id}`,
          })
        )
      }
    )

    // The refund has to come first. Terminalizing before the money is back
    // would make every later payment_intent.succeeded delivery exit on the
    // status check, so a transient Stripe failure would strand the member
    // double-charged with only a log line to show for it.
    scenario(
      'leaves the losing transaction retryable when the refund fails',
      async (scenario: StandardScenario) => {
        const winner = scenario.transaction.three
        mockCurrentUser(asCurrentUser(winner.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(winner)
        )

        await completeTransaction({
          id: winner.id,
          input: { stripePaymentIntentId: 'pi_test_123' },
        })

        const loser = await db.transaction.create({
          data: {
            userId: winner.userId,
            postId: winner.postId,
            amount: winner.amount,
            status: 'PENDING',
          },
        })
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(loser, { id: 'pi_test_456' })
        )
        stripeMock.refunds.create.mockRejectedValue(new Error('stripe is down'))

        await expect(
          completeTransaction({
            id: loser.id,
            input: { stripePaymentIntentId: 'pi_test_456' },
          })
        ).rejects.toThrow('stripe is down')

        // Still PENDING, so the webhook's redelivery comes back and retries the
        // refund. FAILED here would have closed that door.
        const loserRow = await db.transaction.findUnique({
          where: { id: loser.id },
        })
        expect(loserRow?.status).toEqual('PENDING')

        // And it still never granted a second entitlement.
        expect(
          await db.entitlement.findMany({
            where: {
              userId: winner.userId,
              postId: winner.postId,
              deletedAt: null,
            },
          })
        ).toHaveLength(1)
      }
    )

    // A refund revokes by soft delete. The index is partial on deleted_at so
    // that revocation frees the buyer to purchase the item again — a total
    // unique index would lock them out for good.
    scenario(
      'lets a buyer re-purchase after their entitlement is revoked',
      async (scenario: StandardScenario) => {
        const first = scenario.transaction.three
        mockCurrentUser(asCurrentUser(first.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(first)
        )

        await completeTransaction({
          id: first.id,
          input: { stripePaymentIntentId: 'pi_test_123' },
        })

        await db.entitlement.updateMany({
          where: { transactionId: first.id },
          data: { deletedAt: new Date() },
        })

        const second = await db.transaction.create({
          data: {
            userId: first.userId,
            postId: first.postId,
            amount: first.amount,
            status: 'PENDING',
          },
        })
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(second, { id: 'pi_test_789' })
        )

        const result = await completeTransaction({
          id: second.id,
          input: { stripePaymentIntentId: 'pi_test_789' },
        })

        expect(result.status).toEqual('SUCCESS')
        expect(stripeMock.refunds.create).not.toHaveBeenCalled()

        const live = await db.entitlement.findMany({
          where: {
            userId: first.userId,
            postId: first.postId,
            deletedAt: null,
          },
        })
        expect(live).toHaveLength(1)
        expect(live[0].transactionId).toEqual(second.id)
      }
    )
  })

  // Content deletion is a soft delete, so a PENDING transaction survives it and
  // its charge can still settle. createTransactionPaymentIntent refuses to open
  // a NEW charge for deleted content, but an intent opened a minute earlier is
  // already out there — and the StoreKit rail has no creation-time gate at all.
  describe('settling against content that was deleted mid-flight', () => {
    scenario(
      'refunds the charge and grants nothing on the Stripe rail',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three)
        )

        // The artist deletes the post after the intent was opened.
        await db.post.update({
          where: { id: scenario.transaction.three.postId },
          data: { deletedAt: new Date() },
        })

        await expect(
          completeTransaction({
            id: scenario.transaction.three.id,
            input: { stripePaymentIntentId: 'pi_test_123' },
          })
        ).rejects.toThrow('no longer available')

        expect(stripeMock.refunds.create).toHaveBeenCalledWith(
          { payment_intent: 'pi_test_123' },
          expect.objectContaining({
            idempotencyKey: `refund-${scenario.transaction.three.id}`,
          })
        )

        // No entitlement to content every read path hides, and the row is not
        // a sale.
        expect(
          await db.entitlement.findMany({
            where: { transactionId: scenario.transaction.three.id },
          })
        ).toHaveLength(0)
        const row = await db.transaction.findUnique({
          where: { id: scenario.transaction.three.id },
        })
        expect(row?.status).toEqual('FAILED')
      }
    )

    scenario(
      'the webhook refunds it too, rather than granting behind the client',
      async (scenario: StandardScenario) => {
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three)
        )
        await db.post.update({
          where: { id: scenario.transaction.three.postId },
          data: { deletedAt: new Date() },
        })

        await reconcileStripePayment({
          paymentIntentId: 'pi_test_123',
          transactionId: scenario.transaction.three.id,
        })

        expect(stripeMock.refunds.create).toHaveBeenCalled()
        expect(
          await db.entitlement.findMany({
            where: { transactionId: scenario.transaction.three.id },
          })
        ).toHaveLength(0)
      }
    )

    // Deliberate asymmetry, documented rather than accidental: Apple has no
    // developer-initiated refund API, so refusing here would take the buyer's
    // money and give nothing back — and the iOS client would retry into the
    // same refusal on every launch. Granting keeps the purchase recoverable;
    // the error log is what gets it refunded in App Store Connect.
    scenario(
      'still grants on the StoreKit rail, because it cannot refund',
      async (scenario: StandardScenario) => {
        mockCurrentUser(asCurrentUser(scenario.transaction.two.userId))
        allowTestProduct(scenario)
        mockVerify.mockResolvedValue(verifiedPurchaseFor(scenario))

        await db.song.update({
          where: { id: scenario.transaction.two.songId },
          data: { deletedAt: new Date() },
        })

        const result = await completeTransaction({
          id: scenario.transaction.two.id,
          input: { jws: 'signed.jws.payload' },
        })

        expect(result.status).toEqual('SUCCESS')
        expect(stripeMock.refunds.create).not.toHaveBeenCalled()
        expect(
          await db.entitlement.findMany({
            where: { transactionId: scenario.transaction.two.id },
          })
        ).toHaveLength(1)
      }
    )
  })

  // Refunds arrive only as events — from App Store Server Notifications or a
  // Stripe webhook — because neither purchase proof can see one coming. Before
  // this, a refunded buyer kept their content and revenueReport went on paying
  // the artist for the sale.
  describe('reconcileRefund', () => {
    const settle = async (scenario: StandardScenario) => {
      mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
      stripeMock.paymentIntents.retrieve.mockResolvedValue(
        succeededPaymentIntentFor(scenario.transaction.three)
      )
      await completeTransaction({
        id: scenario.transaction.three.id,
        input: { stripePaymentIntentId: 'pi_test_123' },
      })
    }

    scenario(
      'ends the sale and revokes the access',
      async (scenario: StandardScenario) => {
        await settle(scenario)
        const id = scenario.transaction.three.id

        await reconcileRefund({ transactionId: id, source: 'test' })

        // Out of revenue: revenueReport counts SUCCESS only.
        const row = await db.transaction.findUnique({ where: { id } })
        expect(row?.status).toEqual('REFUNDED')

        // Access gone, but the entitlement row stays for audit — and because it
        // is soft-deleted, the buyer is free to purchase the item again.
        const live = await db.entitlement.findMany({
          where: { transactionId: id, deletedAt: null },
        })
        expect(live).toHaveLength(0)
        const all = await db.entitlement.findMany({
          where: { transactionId: id },
        })
        expect(all).toHaveLength(1)
      }
    )

    scenario(
      'is idempotent — a redelivered refund event changes nothing',
      async (scenario: StandardScenario) => {
        await settle(scenario)
        const id = scenario.transaction.three.id

        await reconcileRefund({ transactionId: id, source: 'test' })
        await reconcileRefund({ transactionId: id, source: 'test' })

        const row = await db.transaction.findUnique({ where: { id } })
        expect(row?.status).toEqual('REFUNDED')
        expect(
          await db.entitlement.findMany({ where: { transactionId: id } })
        ).toHaveLength(1)
      }
    )

    // Stripe delivers charge.refunded and payment_intent.succeeded
    // independently, and Apple can refund before the client's completion lands.
    // A refund that arrives first has to close the row, or the completion behind
    // it grants access for a charge that has already been reversed.
    scenario(
      'terminalizes a pending transaction so a later completion cannot grant',
      async (scenario: StandardScenario) => {
        const id = scenario.transaction.three.id

        await reconcileRefund({ transactionId: id, source: 'test' })

        const row = await db.transaction.findUnique({ where: { id } })
        expect(row?.status).toEqual('REFUNDED')

        // The completion that was in flight now finds nothing to claim.
        mockCurrentUser(asCurrentUser(scenario.transaction.three.userId))
        stripeMock.paymentIntents.retrieve.mockResolvedValue(
          succeededPaymentIntentFor(scenario.transaction.three)
        )
        await expect(
          completeTransaction({
            id,
            input: { stripePaymentIntentId: 'pi_test_123' },
          })
        ).rejects.toThrow('Only pending transactions can be completed')

        expect(
          await db.entitlement.findMany({ where: { transactionId: id } })
        ).toHaveLength(0)
      }
    )

    scenario(
      'ignores a transaction that already failed',
      async (scenario: StandardScenario) => {
        const id = scenario.transaction.three.id
        await db.transaction.update({
          where: { id },
          data: { status: 'FAILED' },
        })

        await reconcileRefund({ transactionId: id, source: 'test' })

        const row = await db.transaction.findUnique({ where: { id } })
        expect(row?.status).toEqual('FAILED')
      }
    )

    scenario(
      'ignores a transaction it does not know',
      async (_scenario: StandardScenario) => {
        await expect(
          reconcileRefund({
            transactionId: '00000000-0000-0000-0000-000000000000',
            source: 'test',
          })
        ).resolves.toBeUndefined()
      }
    )
  })

  // An artist reads its sales in revenueReport. The buyer's identity and the
  // raw App Store record must go only to the buyer and to an admin.
  describe('Transaction.user and Transaction.appStoreTransaction', () => {
    const resolve = (root: { id: string; userId: string }) => ({
      root: { ...root, appStoreTransaction: { raw: true } },
    })

    scenario(
      'gives the buyer identity to the buyer',
      async (scenario: StandardScenario) => {
        const { id, userId } = scenario.transaction.two
        mockCurrentUser(asCurrentUser(userId))
        const user = await (Transaction.user as never as Function)(
          {},
          resolve({ id, userId })
        )
        expect(user?.id).toEqual(userId)
      }
    )

    scenario(
      'refuses the buyer identity to another user',
      async (scenario: StandardScenario) => {
        const { id, userId } = scenario.transaction.two
        mockCurrentUser({
          id: scenario.transaction.three.userId,
          roles: 'ARTIST',
        } as Parameters<typeof mockCurrentUser>[0])
        expect(() =>
          (Transaction.user as never as Function)({}, resolve({ id, userId }))
        ).toThrow("You don't have permission to do that")
        expect(
          (Transaction.appStoreTransaction as never as Function)(
            {},
            resolve({ id, userId })
          )
        ).toBeNull()
      }
    )
  })
})
