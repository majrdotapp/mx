import { Decimal } from 'decimal.js'

import { assertSellablePrice } from './offer'

describe('assertSellablePrice', () => {
  it('asks for a price when there is none', () => {
    expect(() => assertSellablePrice(null)).toThrow(
      'Set a price to sell this item.'
    )
    expect(() => assertSellablePrice(undefined)).toThrow(
      'Set a price to sell this item.'
    )
  })

  it('refuses a price under the $0.50 Stripe minimum', () => {
    expect(() => assertSellablePrice(new Decimal('0.49'))).toThrow(
      'The price must be at least $0.50.'
    )
    expect(() => assertSellablePrice(new Decimal('0'))).toThrow(
      'The price must be at least $0.50.'
    )
    expect(() => assertSellablePrice(new Decimal('-5'))).toThrow(
      'The price must be at least $0.50.'
    )
    expect(() => assertSellablePrice(new Decimal('NaN'))).toThrow(
      'The price must be at least $0.50.'
    )
  })

  it('refuses a third decimal place', () => {
    expect(() => assertSellablePrice(new Decimal('1.999'))).toThrow(
      'Use a price in dollars and cents, such as 1.99.'
    )
  })

  it('accepts a price at or above the minimum in dollars and cents', () => {
    expect(() => assertSellablePrice(new Decimal('0.50'))).not.toThrow()
    expect(() => assertSellablePrice(new Decimal('1.99'))).not.toThrow()
    expect(() => assertSellablePrice(5)).not.toThrow()
    expect(() => assertSellablePrice('9.9')).not.toThrow()
  })
})
