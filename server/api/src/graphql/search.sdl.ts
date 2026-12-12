export const schema = gql`
  type SearchResult {
    rank: Int!
    artistId: UUID!
    artistName: String!
    songId: UUID!
    songTitle: String!
    label: String!
  }

  type Query {
    search(query: String!, n: Int): [SearchResult!]! @skipAuth
  }
`
