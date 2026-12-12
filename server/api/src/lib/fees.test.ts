import {
  artistEarnings,
  processingFee,
  majrPlatformFeeRate,
  appleStoreKitFeeRate,
  stripeFeeRate,
  stripeFeeFixedCents,
} from './fees'

// The rate readers read env at call time, so snapshot and restore the fee vars
// around each test to keep overrides from leaking between cases.
const FEE_VARS = [
  'MAJR_PLATFORM_FEE_RATE',
  'APPLE_STOREKIT_FEE_RATE',
  'STRIPE_FEE_RATE',
  'STRIPE_FEE_FIXED_CENTS',
] as const

describe('fees', () => {
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const key of FEE_VARS) {
      saved[key] = process.env[key]
      delete process.env[key]
    }
  })

  afterEach(() => {
    for (const key of FEE_VARS) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  })

  describe('rate readers', () => {
    it('fall back to current policy when unset', () => {
      expect(majrPlatformFeeRate()).toBe(0.2)
      expect(appleStoreKitFeeRate()).toBe(0.15)
      expect(stripeFeeRate()).toBe(0.029)
      expect(stripeFeeFixedCents()).toBe(30)
    })

    it('read overrides from env', () => {
      process.env.MAJR_PLATFORM_FEE_RATE = '0.25'
      process.env.APPLE_STOREKIT_FEE_RATE = '0.30'
      expect(majrPlatformFeeRate()).toBe(0.25)
      expect(appleStoreKitFeeRate()).toBe(0.3)
    })

    it('ignore malformed or negative overrides and keep the default', () => {
      process.env.MAJR_PLATFORM_FEE_RATE = 'banana'
      process.env.APPLE_STOREKIT_FEE_RATE = '-0.1'
      expect(majrPlatformFeeRate()).toBe(0.2)
      expect(appleStoreKitFeeRate()).toBe(0.15)
    })

    it('reject a percentage rate above one (a "20 = 20%" typo)', () => {
      process.env.MAJR_PLATFORM_FEE_RATE = '20'
      process.env.APPLE_STOREKIT_FEE_RATE = '15'
      process.env.STRIPE_FEE_RATE = '2.9'
      expect(majrPlatformFeeRate()).toBe(0.2)
      expect(appleStoreKitFeeRate()).toBe(0.15)
      expect(stripeFeeRate()).toBe(0.029)
    })

    it('allow a fixed cents fee above one (it is cents, not a fraction)', () => {
      process.env.STRIPE_FEE_FIXED_CENTS = '45'
      expect(stripeFeeFixedCents()).toBe(45)
    })
  })

  describe('processingFee', () => {
    it('applies the StoreKit commission on the StoreKit rail', () => {
      // 10.00 x 0.15 = 1.50
      expect(
        processingFee({ amount: '10.00', paymentRail: 'STOREKIT' }).toFixed(2)
      ).toBe('1.50')
    })

    it('treats a legacy null rail as StoreKit', () => {
      expect(
        processingFee({ amount: '10.00', paymentRail: null }).toFixed(2)
      ).toBe('1.50')
    })

    it('uses the actual captured fee on the Stripe rail', () => {
      // 62 cents captured -> 0.62, independent of amount and config
      expect(
        processingFee({
          amount: '10.00',
          paymentRail: 'STRIPE',
          stripeFeeCents: 62,
        }).toFixed(2)
      ).toBe('0.62')
    })

    it('falls back to the configured Stripe rate when no fee was captured', () => {
      // 10.00 x 0.029 + 0.30 = 0.59
      expect(
        processingFee({ amount: '10.00', paymentRail: 'STRIPE' }).toFixed(2)
      ).toBe('0.59')
    })
  })

  describe('artistEarnings', () => {
    it('matches the legacy gross x 0.85 x 0.80 result for StoreKit', () => {
      // 10.00 x 0.85 x 0.80 = 6.80
      expect(
        artistEarnings({ amount: '10.00', paymentRail: 'STOREKIT' }).toFixed(2)
      ).toBe('6.80')
    })

    it('treats a legacy null rail identically to StoreKit (backward compatible)', () => {
      expect(
        artistEarnings({ amount: '10.00', paymentRail: null }).toFixed(2)
      ).toBe('6.80')
    })

    it('uses the real Stripe fee then the MAJR cut on the Stripe rail', () => {
      // (10.00 - 0.62) x 0.80 = 7.504 -> 7.50
      expect(
        artistEarnings({
          amount: '10.00',
          paymentRail: 'STRIPE',
          stripeFeeCents: 62,
        }).toFixed(2)
      ).toBe('7.50')
    })

    it('falls back to the configured Stripe rate when no fee was captured', () => {
      // (10.00 - (10 x 0.029 + 0.30)) x 0.80 = (10 - 0.59) x 0.80 = 7.528 -> 7.53
      expect(
        artistEarnings({ amount: '10.00', paymentRail: 'STRIPE' }).toFixed(2)
      ).toBe('7.53')
    })

    it('honors an env override of the MAJR platform rate', () => {
      process.env.MAJR_PLATFORM_FEE_RATE = '0.10'
      // (10.00 - 1.50) x 0.90 = 7.65
      expect(
        artistEarnings({ amount: '10.00', paymentRail: 'STOREKIT' }).toFixed(2)
      ).toBe('7.65')
    })
  })
})
