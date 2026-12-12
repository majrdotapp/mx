export const schema = gql`
  enum TrackType {
    MASTER
    DEMO
    VOICE_MEMO
    COMMENTARY
  }

  type Track {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!

    title: String!
    filename: String
    caption: String!
    type: TrackType!
    sortOrder: Int
    audio: Audio
    coverImage: Image

    song: Song

    price: Decimal
    tier: OfferTier!
    requiresEntitlement: Boolean!
    userHasEntitlement: Boolean
  }

  input CreateTrackInput {
    title: String!
    caption: String
    type: TrackType
    price: Decimal
    tier: OfferTier
    sortOrder: Int
    uploadId: UUID!
  }

  input UpdateTrackInput {
    title: String
    caption: String
    type: TrackType
    price: Decimal
    tier: OfferTier
    sortOrder: Int
  }

  type Mutation {
    createTrack(
      songId: UUID
      songSlug: String
      input: CreateTrackInput!
    ): Track! @requireAuth(roles: ["ADMIN", "ARTIST"])
    updateTrack(id: UUID!, input: UpdateTrackInput!): Track!
      @requireAuth(roles: ["ADMIN", "ARTIST"])
    deleteTrack(id: UUID!): Boolean @requireAuth(roles: ["ADMIN", "ARTIST"])
  }
`
