import { db } from 'src/lib/db'

import {
  products,
  productsCache,
  sellingTerms,
  updateEntitlements,
} from './products'

// Mock the db so we can assert whether the catastrophic updateMany fires.
// A real DB is unnecessary here — we only care about the guard's control flow.
jest.mock('src/lib/db', () => ({
  db: {
    artist: {
      updateMany: jest.fn(),
    },
    product: {
      findMany: jest.fn(),
    },
  },
}))

describe('updateEntitlements', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('does not call updateMany when stripeCustomerId is falsy', async () => {
    // Without the guard, Prisma treats a `where: { stripeCustomerId: undefined }`
    // as no filter and would flip commerceEnabled for EVERY artist.
    await updateEntitlements({
      stripeCustomerId: undefined,
      entitlements: [{ lookup_key: 'commerce' }],
    })

    expect(db.artist.updateMany).not.toHaveBeenCalled()
  })

  it('calls updateMany scoped to the customer when stripeCustomerId is present', async () => {
    await updateEntitlements({
      stripeCustomerId: 'cus_123',
      entitlements: [],
    })

    expect(db.artist.updateMany).toHaveBeenCalledTimes(1)
    expect(db.artist.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { stripeCustomerId: 'cus_123' },
      })
    )
  })
})

describe('products cache', () => {
  const row = { id: 'p1', defaultPrice: 500, recurringInterval: 'month' }

  beforeEach(() => {
    jest.clearAllMocks()
    productsCache.clear()
    ;(db.product.findMany as jest.Mock).mockResolvedValue([row])
  })

  it('serves repeat reads from the cache within the TTL', async () => {
    await products(undefined, undefined)
    const result = await products(undefined, undefined)

    expect(db.product.findMany).toHaveBeenCalledTimes(1)
    expect(result).toEqual([
      expect.objectContaining({ id: 'p1', defaultPrice: '500e-2' }),
    ])
  })

  it('refetches after the cache is busted', async () => {
    await products(undefined, undefined)
    productsCache.clear() // what updateProduct does after an upsert
    await products(undefined, undefined)

    expect(db.product.findMany).toHaveBeenCalledTimes(2)
  })
})

// The upsell promises artists these numbers, and revenueReport pays them from
// the same fee policy. If the two ever read different rates, artists are
// promised one payout and credited another.
describe('sellingTerms', () => {
  const saved = {
    apple: process.env.APPLE_STOREKIT_FEE_RATE,
    majr: process.env.MAJR_PLATFORM_FEE_RATE,
  }
  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
  afterEach(() => {
    restore('APPLE_STOREKIT_FEE_RATE', saved.apple)
    restore('MAJR_PLATFORM_FEE_RATE', saved.majr)
  })

  it('quotes $4.75 of a $6.99 song under the default policy', async () => {
    delete process.env.APPLE_STOREKIT_FEE_RATE
    delete process.env.MAJR_PLATFORM_FEE_RATE

    expect(await sellingTerms()).toEqual({
      songPrice: '6.99',
      artistEarningsPerSong: '4.75',
      artistShare: 0.8,
    })
  })

  it('follows a changed Apple rate, as the report does', async () => {
    // Leaving the Small Business Program takes Apple from 15% to 30%.
    process.env.APPLE_STOREKIT_FEE_RATE = '0.30'

    expect((await sellingTerms()).artistEarningsPerSong).toEqual('3.91')
  })

  it('follows a changed platform share', async () => {
    process.env.MAJR_PLATFORM_FEE_RATE = '0.10'

    const terms = await sellingTerms()
    expect(terms.artistShare).toBeCloseTo(0.9)
    expect(terms.artistEarningsPerSong).toEqual('5.35')
  })
})
