export const schema = gql`
  type Post {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!
    takenAt: DateTime

    title: String!
    caption: String!

    images: [Image!]!
    videos: [Video!]!

    song: Song!
    # The song's artist for a song-backed post, else the post's own artist.
    artist: Artist

    price: Decimal
    tier: OfferTier!
    requiresEntitlement: Boolean!
    userHasEntitlement: Boolean

    image: Image
      @deprecated(
        reason: "Posts can now contain multiple images. Use images field instead."
      )

    video: Video
      @deprecated(
        reason: "Posts can now contain multiple videos. Use vidoes field instead."
      )
  }

  type PostEdge {
    node: Post!
    cursor: String!
  }

  type PostConnection {
    pageInfo: PageInfo!
    edges: [PostEdge!]!
    totalCount: Int!
  }

  type Query {
    # A shuffled feed of free posts from every artist. One seed in [0, 1) is
    # one stable shuffle: page it with after and a fan sees each post at
    # most once. Pick a new seed for a new shuffle.
    discoverPosts(seed: Float!, after: String, first: Int): PostConnection!
      @skipAuth
  }

  input CreatePostInput {
    takenAt: DateTime
    title: String
    caption: String
    tier: OfferTier
    price: Decimal
    uploadIds: [UUID!]!
  }

  input UpdatePostInput {
    takenAt: DateTime
    title: String
    caption: String
    tier: OfferTier
    price: Decimal
  }

  type Mutation {
    createPost(
      songId: UUID
      songSlug: String
      artistId: UUID
      input: CreatePostInput!
    ): Post! @requireAuth
    updatePost(id: UUID!, input: UpdatePostInput!): Post!
      @requireAuth(roles: ["ADMIN", "ARTIST"])
    deletePost(id: UUID!): Boolean @requireAuth(roles: ["ADMIN", "ARTIST"])
  }
`
