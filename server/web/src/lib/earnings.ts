import { useQuery } from '@redwoodjs/web'

import { PRODUCT } from 'src/lib/product'

export const SELL_PLAN_NAME = `Sell on ${PRODUCT.displayName}`

// The numbers the selling upsell quotes to artists come from the API, which
// computes them with the same fee policy the earnings report pays from
// (api/src/lib/fees.ts). Never hard-code them here: the rates are runtime
// configuration, and a copy would promise one payout while the report credits
// another.
export const SELLING_TERMS_QUERY = gql`
  query SellingTermsQuery {
    sellingTerms {
      songPrice
      artistEarningsPerSong
      artistShare
    }
  }
`

export type SellingTerms = {
  songPrice: number
  artistEarningsPerSong: number
  artistShare: number
}

// Null until the terms load, or if they fail to. Callers then leave the numbers
// out rather than guess them.
export const useSellingTerms = (): SellingTerms | null => {
  const { data } = useQuery(SELLING_TERMS_QUERY)
  const terms = data?.sellingTerms
  if (!terms) return null

  return {
    songPrice: Number(terms.songPrice),
    artistEarningsPerSong: Number(terms.artistEarningsPerSong),
    artistShare: Number(terms.artistShare),
  }
}

export const dollars = (amount: number) => `$${amount.toFixed(2)}`

export const percent = (share: number) => `${Math.round(share * 100)}%`

// How many song sales a month pay for a plan at this monthly price.
export const salesToCoverPlan = (monthlyPrice: number, perSale: number) =>
  Math.max(1, Math.ceil(monthlyPrice / perSale))
