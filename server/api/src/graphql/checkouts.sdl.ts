export const schema = gql`
  enum SessionStatus {
    OPEN
    COMPLETE
    EXPIRED
  }

  enum PaymentStatus {
    PAID
    UNPAID
    NO_PAYMENT_REQUIRED
  }

  type CheckoutSession {
    id: String!
    clientSecret: String!
    status: SessionStatus!
    paymentStatus: PaymentStatus!
  }

  input CreateCheckoutSessionInput {
    artistId: UUID!
    productId: String!
  }

  type Mutation {
    createCheckoutSession(input: CreateCheckoutSessionInput!): CheckoutSession!
      @requireAuth
    completeCheckoutSession(id: String!): Boolean @requireAuth
  }

  type Query {
    checkoutSession(id: String!): CheckoutSession! @requireAuth
  }
`
