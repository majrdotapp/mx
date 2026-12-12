import {
  SELL_PLAN_NAME,
  dollars,
  percent,
  salesToCoverPlan,
} from './earnings'

// The amounts themselves come from the API (sellingTerms, tested there against
// the fee policy). These are the helpers that turn them into copy.
describe('earnings', () => {
  it('formats an amount as dollars and cents', () => {
    expect(dollars(4.75)).toEqual('$4.75')
  })

  it('formats a share as a whole percent', () => {
    expect(percent(0.8)).toEqual('80%')
  })

  it('counts two $4.75 sales to cover the $8.99 plan', () => {
    expect(salesToCoverPlan(8.99, 4.75)).toEqual(2)
  })

  it('never asks for fewer than one sale', () => {
    expect(salesToCoverPlan(0, 4.75)).toEqual(1)
  })

  it('names the plan after the product', () => {
    expect(SELL_PLAN_NAME).toEqual('Sell on MX')
  })
})
