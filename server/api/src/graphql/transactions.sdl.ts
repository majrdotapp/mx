export const schema = gql`
  type Transaction {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime
    userId: UUID!
    user: User!

    song: Song
    songId: UUID
    track: Track
    trackId: UUID
    post: Post
    postId: UUID

    appStoreTransaction: JSONObject
    amount: Decimal!
    status: TransactionStatus!
    # Entitlement: [Entitlement]!
  }

  enum TransactionStatus {
    PENDING
    SUCCESS
    CANCELED
    FAILED
    REFUNDED
  }

  # type Query {
  #   transactions: [Transaction!]! @requireAuth
  #   transaction(id: UUID!): Transaction @requireAuth
  # }

  input CreateTransactionInput {
    songId: UUID
    trackId: UUID
    postId: UUID
  }

  input CompleteTransactionInput {
    appStoreTransaction: String
    # StoreKit 2 signed transaction (Transaction.jwsRepresentation). This is the
    # only forgery-proof proof of purchase; the server verifies its Apple
    # signature before granting an entitlement. See api/src/lib/appStore.ts.
    jws: String
    # Stripe PaymentIntent id for Apple Pay purchases (tracks/posts, which use
    # arbitrary artist-set prices and can't go through fixed StoreKit tiers). The
    # server retrieves the PaymentIntent and requires it to have succeeded, be
    # bound to this transaction (metadata.transactionId), and match the amount
    # before granting. See api/src/lib/stripe.ts.
    stripePaymentIntentId: String
  }

  # What the iOS client needs to confirm an Apple Pay payment with Stripe: the
  # client secret to confirm with, and the intent id to send back on
  # completeTransaction. Both are returned explicitly so the client never has to
  # parse the id out of the secret.
  type StripePaymentIntent {
    id: String!
    clientSecret: String!
  }

  type Query {
    adminGetTransactions: [Transaction!]! @requireAuth(roles: ["ADMIN"])
    transaction(id: UUID!): Transaction @requireAuth
  }

  type Mutation {
    createTransaction(input: CreateTransactionInput!): Transaction! @requireAuth
    # Returns the Stripe PaymentIntent id + client secret. The iOS client confirms
    # the Apple Pay payment with the secret (via the Stripe SDK), then sends the id
    # back on completeTransaction (input.stripePaymentIntentId) for server
    # verification.
    createTransactionPaymentIntent(transactionId: UUID!): StripePaymentIntent!
      @requireAuth
    completeTransaction(
      id: UUID!
      input: CompleteTransactionInput!
    ): Transaction! @requireAuth
  }
`
