export const schema = gql`
  type PageInfo {
    hasNextPage: Boolean!
    endCursor: String
  }
`
