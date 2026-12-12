export const schema = gql`
  type RevenueReport {
    createdAt: DateTime!
    artist: Artist!
    transactions: [Transaction!]!
    releases: [DateTime!]!
    lifetimeUnitSales: Int!
    premiumPurchases: Int!
    grossRevenue: Decimal
    lifetimeEarnings: Decimal
  }

  type Query {
    revenueReport(artistId: UUID): RevenueReport!
      @requireAuth(roles: ["ADMIN", "ARTIST"])
  }
`
