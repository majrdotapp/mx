export const schema = gql`
  type DeviceToken {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!

    userId: String!
    token: String!
  }

  type Mutation {
    updateDeviceToken(token: String!): DeviceToken! @requireAuth
  }
`
