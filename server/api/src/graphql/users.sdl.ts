export const schema = gql`
  type User {
    id: UUID!
    phone: String
    email: String
    createdAt: DateTime!
    updatedAt: DateTime!
    lastSeenAt: DateTime @requireAuth(roles: ["ADMIN"])
    roles: UserRole
    fanProfile: FanProfile
    entitlements: [Entitlement!]! @requireAuth(roles: ["ADMIN"])
    memberOf: [Artist!]!
  }

  enum UserRole {
    ADMIN
    ARTIST
    FAN
  }

  type Query {
    me: User! @requireAuth
    adminGetUsers: [User!]! @requireAuth(roles: ["ADMIN"])
    adminGetUser(id: UUID!): User! @requireAuth(roles: ["ADMIN"])
  }

  type Mutation {
    deleteUser(id: UUID!): Boolean @requireAuth
  }
`
