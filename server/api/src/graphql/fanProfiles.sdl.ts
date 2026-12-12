export const schema = gql`
  type FanProfile {
    id: UUID!
    userId: String!
    birthday: DateTime
    email: String
    phone: String
    location: String
    followingArtists: [Artist!]!
    followingSongs: [Song!]!
  }

  type Query {
    fanProfile(userId: String!): FanProfile @requireAuth
  }

  input UpdateFanProfileInput {
    birthday: DateTime
    email: String
    phone: String
    location: String
  }

  type Mutation {
    updateFanProfile(
      userId: String!
      input: UpdateFanProfileInput!
    ): FanProfile! @requireAuth
    followArtist(artistId: UUID!): FanProfile! @requireAuth
    unfollowArtist(artistId: UUID!): FanProfile! @requireAuth
    followSong(songId: UUID!): FanProfile! @requireAuth
    unfollowSong(songId: UUID!): FanProfile! @requireAuth
  }
`
