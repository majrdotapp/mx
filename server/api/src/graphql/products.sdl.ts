export const schema = gql`
  enum RecurringInterval {
    DAY
    WEEK
    MONTH
    YEAR
  }

  type Product {
    id: String!

    name: String!
    marketingFeatures: [String]!
    defaultPrice: Decimal!
    recurringInterval: RecurringInterval

    createdAt: DateTime! @requireAuth(roles: ["ADMIN"])
    updatedAt: DateTime! @requireAuth(roles: ["ADMIN"])
    defaultPriceId: String! @requireAuth(roles: ["ADMIN"])
    featureId: String! @requireAuth(roles: ["ADMIN"])
    entitlementId: String! @requireAuth(roles: ["ADMIN"])
    entitlementLookupKey: String! @requireAuth(roles: ["ADMIN"])
  }

  """
  What selling pays an artist, from the same fee policy the earnings report
  uses (api/src/lib/fees.ts). The upsell quotes these, so a changed rate
  changes the promise and the payout together.
  """
  type SellingTerms {
    "What fans pay for a paid song."
    songPrice: Decimal!
    "What the artist keeps from one song sale, after Apple and MAJR's share."
    artistEarningsPerSong: Decimal!
    "The artist's share of what is left after the payment fee, e.g. 0.8."
    artistShare: Float!
  }

  type Query {
    products: [Product!]! @requireAuth
    product(id: String!): Product @requireAuth
    sellingTerms: SellingTerms! @requireAuth(roles: ["ADMIN", "ARTIST"])
  }
`
