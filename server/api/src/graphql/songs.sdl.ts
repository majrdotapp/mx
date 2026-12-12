export const schema = gql`
  enum SongStatus {
    DRAFT
    RELEASED
  }

  enum OfferTier {
    FREE
    PROMOTIONAL
    PAID
  }

  type Song {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!
    releasedAt: DateTime

    artistId: UUID!
    status: SongStatus!
    title: String!
    slug: String!
    coverImage: Image
    coverVideo: Video
    artist: Artist!

    content: SongContent
      @deprecated(
        reason: "This field is no longer supported. Access content fields directly from the Song type."
      )

    preview: SongContent @skipAuth

    isFollowing: Boolean! @requireAuth

    price: Decimal
    tier: OfferTier!
    requiresEntitlement: Boolean!
    userHasEntitlement: Boolean
    entitlements: [Entitlement!]! @requireAuth(roles: ["ADMIN"])

    """
    limit bounds the list AFTER tier/entitlement filtering (limit: 3 means "3
    tracks you can see"), clamped server-side. Omitted = all, as before.
    """
    tracks(limit: Int): [Track!]! @requireAuth
    adminTracks: [Track!]! @requireAuth(roles: ["ADMIN", "ARTIST"])
    posts(limit: Int): [Post!]! @requireAuth
    postsV2(first: Int, after: String): PostConnection! @skipAuth
    adminPosts: [Post!] @requireAuth(roles: ["ADMIN", "ARTIST"])
    lyrics: [LyricSection!]! @requireAuth

    premiumTracks(limit: Int): [Track!]! @requireAuth
    premiumPosts(limit: Int): [Post!]! @requireAuth

    """
    True when the song sells any paid post or track, whether or not the viewer
    owns it. premiumPosts/premiumTracks list only owned items, so they cannot
    tell a fan there is something to buy; this can. Reveals existence only,
    never the content.
    """
    hasPaidExtras: Boolean! @skipAuth

    isPromoted: Boolean! @skipAuth

    lyricsDocument: JSONObject @requireAuth(roles: ["ADMIN", "ARTIST"])

    uploads: [Upload!]! @requireAuth(roles: ["ADMIN", "ARTIST"])
  }

  input SongInput {
    title: String!
    slug: String
    tier: OfferTier
    price: Decimal
    coverImage: ImageInput
    coverVideo: VideoInput
  }

  input UpdateSongInput {
    title: String
    tier: OfferTier
    price: Decimal
    status: SongStatus
  }

  type SongEdge {
    node: Song!
    cursor: String!
  }

  type SongConnection {
    pageInfo: PageInfo!
    edges: [SongEdge!]!
    totalCount: Int!
  }

  type Query {
    song(id: UUID, artistSlug: String, songSlug: String): Song @skipAuth
    songs(id: UUID, artistSlug: String, songSlug: String, limit: Int): [Song]
      @skipAuth
    adminGetSong(id: UUID, slug: String): Song!
      @requireAuth(roles: ["ARTIST", "ADMIN"])
    adminGetSongs: [Song!]! @requireAuth(roles: ["ADMIN"])
  }

  input SetCoverMediaInput {
    imageId: UUID
    videoId: UUID
  }

  type Mutation {
    importSong(input: JSONObject!): JSONObject! @requireAuth(roles: ["ADMIN"])
    createSong(artistId: UUID, artistSlug: String, input: SongInput!): Song!
      @requireAuth(roles: ["ADMIN", "ARTIST"])
    updateSong(id: UUID!, input: UpdateSongInput!): Song!
      @requireAuth(roles: ["ADMIN", "ARTIST"])
    deleteSong(id: UUID!): Boolean @requireAuth(roles: ["ADMIN", "ARTIST"])
    setCoverMedia(songId: UUID!, input: SetCoverMediaInput!): Song!
      @requireAuth(roles: ["ADMIN", "ARTIST"])

    publishSong(id: UUID!, publishedAt: DateTime): JSONObject!
      @requireAuth(roles: ["ADMIN"])
  }
`
