export const schema = gql`
  type AccountDeletionRequest {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime
    userId: String!
  }

  type Mutation {
    createAccountDeletionRequest: AccountDeletionRequest! @requireAuth
  }
`
