export const schema = gql`
  type Image {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!

    path: String!
    aspectRatio: Float!
  }

  input ImageInput {
    path: String!
    aspectRatio: Float!
  }
`
