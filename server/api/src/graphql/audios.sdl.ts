export const schema = gql`
  type Audio {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!
    path: String!
    duration: Int!
  }
`
