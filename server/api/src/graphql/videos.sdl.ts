export const schema = gql`
  type Video {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!

    path: String!
    aspectRatio: Float!
    duration: Int!
    poster: Image!
  }

  input VideoInput {
    path: String!
    aspectRatio: Float!
    duration: Int!
    poster: ImageInput!
  }
`
