export const schema = gql`
  type SongContent {
    publishedAt: DateTime!
    tracks: [Track!]!
    posts: [Post!]!
    lyrics: [LyricSection!]!

    premiumTracks: [Track!]! @requireAuth
    premiumPosts: [Post!]! @requireAuth
  }
`
