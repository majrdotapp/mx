import Decimal from 'decimal.js'

// Central place for the configurable economics of a purchase. These rates are
// business policy, NOT transaction facts, so they live in env (server-only) and
// can be tuned per environment without hunting hardcoded percentages through the
// code. The defaults encode today's policy; nothing in reporting or transaction
// logic should hardcode a fee percentage — read it from here.
//
//   MAJR_PLATFORM_FEE_RATE   MAJR's platform cut, applied on BOTH rails (0.20 = 20%)
//   APPLE_STOREKIT_FEE_RATE  Apple's StoreKit commission on IAP songs (0.15 = 15%)
//   STRIPE_FEE_RATE          Stripe's percentage fee — fallback only, used when the
//                            actual per-charge fee wasn't captured (0.029 = 2.9%)
//   STRIPE_FEE_FIXED_CENTS   Stripe's fixed per-charge fee — same fallback (30 = $0.30)
//
// Rates are read at call time (not module load) so a config change takes effect
// without a redeploy and so tests can vary them. NOTE: these are current-policy
// values — changing one re-computes ALL historical earnings in reports, since a
// report derives earnings live from stored amounts. The Stripe processing fee is
// the exception: the real fee is snapshotted per transaction (stripeFeeCents) at
// completion, so tuning STRIPE_FEE_RATE only affects rows that never captured one.
// If MAJR/Apple rates must be frozen per historical transaction, that needs a
// per-transaction snapshot (a follow-up), not a change here.

// A percentage rate is a fraction in [0, 1]. A value outside that range — e.g.
// `20` written for "20%" — is a configuration mistake that would yield negative
// or nonsensical earnings (a platform rate of 20 makes the multiplier 1 - 20),
// so fall back to the safe default rather than trust it.
const readRate = (name: string, fallback: number): number => {
  const raw = process.env[name]
  if (raw == null || raw.trim() === '') return fallback
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : fallback
}

// A fixed fee is a nonnegative amount of cents, not a fraction, so it has no
// upper bound.
const readCents = (name: string, fallback: number): number => {
  const raw = process.env[name]
  if (raw == null || raw.trim() === '') return fallback
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

export const majrPlatformFeeRate = () => readRate('MAJR_PLATFORM_FEE_RATE', 0.2)
export const appleStoreKitFeeRate = () =>
  readRate('APPLE_STOREKIT_FEE_RATE', 0.15)
export const stripeFeeRate = () => readRate('STRIPE_FEE_RATE', 0.029)
export const stripeFeeFixedCents = () => readCents('STRIPE_FEE_FIXED_CENTS', 30)

export type FeeInputs = {
  amount: Decimal.Value
  paymentRail?: 'STOREKIT' | 'STRIPE' | null
  stripeFeeCents?: number | null
}

// The payment rail's processing fee for a single transaction, in dollars.
//   • STRIPE: the ACTUAL per-charge fee captured at completion when available,
//     otherwise the configured Stripe rate + fixed fee. Apple takes 0% here.
//   • STOREKIT and legacy null rows: Apple's StoreKit commission. Every purchase
//     that predates the Stripe rail settled through StoreKit/IAP, so treating a
//     null rail as StoreKit reproduces those rows' historical fees exactly.
export const processingFee = ({
  amount,
  paymentRail,
  stripeFeeCents,
}: FeeInputs): Decimal => {
  const gross = new Decimal(amount)

  if (paymentRail === 'STRIPE') {
    if (stripeFeeCents != null) {
      return new Decimal(stripeFeeCents).div(100)
    }
    return gross
      .mul(stripeFeeRate())
      .add(new Decimal(stripeFeeFixedCents()).div(100))
  }

  return gross.mul(appleStoreKitFeeRate())
}

// Artist earnings for a single transaction, in dollars:
//   (amount − processingFee) × (1 − MAJR platform rate)
// Returns an unrounded Decimal; sum first, round the total once, so a report of
// N all-StoreKit rows matches the old sum-then-fee math to the cent.
export const artistEarnings = (inputs: FeeInputs): Decimal => {
  const gross = new Decimal(inputs.amount)
  return gross
    .sub(processingFee(inputs))
    .mul(new Decimal(1).sub(majrPlatformFeeRate()))
}
