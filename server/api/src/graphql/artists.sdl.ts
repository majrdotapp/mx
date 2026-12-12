export const schema = gql`
  type Artist {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!

    name: String!
    slug: String!
    storeUrl: String
    commerceEnabled: Boolean
    songs(slug: String, limit: Int): [Song!]! @skipAuth
    songsV2(first: Int, after: String): SongConnection! @skipAuth
    coverImage: Image
    coverVideo: Video
    isPublished: Boolean!
    isFollowing: Boolean! @requireAuth
    contact: Contact @requireAuth(roles: ["ADMIN", "ARTIST"])

    feed(first: Int, after: String): ProjectFeedEventConnection! @skipAuth
    members: [User] @requireAuth(roles: ["ADMIN", "ARTIST"])
  }

  input CreateArtistInput {
    name: String!
    slug: String
    email: String
    coverImage: ImageInput
    coverVideo: VideoInput
    storeUrl: String
  }

  input UpdateArtistInput {
    name: String!
    email: String
    coverImage: ImageInput
    coverVideo: VideoInput
    storeUrl: String
  }

  type ArtistEdge {
    node: Artist!
    cursor: String!
  }

  type ArtistConnection {
    edges: [ArtistEdge!]!
    pageInfo: PageInfo!
    totalCount: Int!
  }

  input SetProfileMediaInput {
    imageId: UUID
    videoId: UUID
  }

  type Mutation {
    createArtist(input: CreateArtistInput!): Artist!
      @requireAuth(roles: ["ADMIN"])
    updateArtist(id: UUID!, input: UpdateArtistInput!): Artist!
      @requireAuth(roles: ["ADMIN", "ARTIST"])
    deleteArtist(id: UUID!): Boolean @requireAuth(roles: ["ADMIN"])

    setProfileMedia(
      id: UUID
      slug: String
      input: SetProfileMediaInput!
    ): Artist! @requireAuth(roles: ["ADMIN", "ARTIST"])
  }
  type AdminGetArtist {
    artist: Artist!
    currentUserRole: String!
  }
  type Query {
    artists(limit: Int, first: Int, after: String): [Artist!]! @skipAuth
    artistsV2(first: Int, after: String): ArtistConnection! @skipAuth
    adminGetArtists: [Artist!]! @requireAuth(roles: ["ADMIN", "ARTIST"])
    adminGetArtist(id: UUID, slug: String): AdminGetArtist!
      @requireAuth(roles: ["ADMIN", "ARTIST"])
    artist(id: UUID, slug: String): Artist @skipAuth
  }
`
