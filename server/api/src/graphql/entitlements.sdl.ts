export const schema = gql`
  type Entitlement {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime
    user: User!
    userId: String!
    song: Song
    songId: UUID
    track: Track
    trackId: UUID
    post: Post
    postId: UUID

    transaction: Transaction
    transactionId: String
  }

  type Query {
    entitlements(userId: UUID, songId: UUID): [Entitlement!]!
      @requireAuth(roles: ["ADMIN"])
    entitlement(id: UUID!): Entitlement @requireAuth(roles: ["ADMIN"])
  }

  input GrantEntitlementInput {
    userId: UUID!
    songId: UUID
    trackId: UUID
    postId: UUID
  }

  input RevokeEntitlementInput {
    userId: UUID!
    songId: UUID
    trackId: UUID
    postId: UUID
  }

  type Mutation {
    grantEntitlement(input: GrantEntitlementInput!): Entitlement!
      @requireAuth(roles: ["ADMIN"])
    revokeEntitlement(id: UUID!): Entitlement! @requireAuth(roles: ["ADMIN"])
  }
`
