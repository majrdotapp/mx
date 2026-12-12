export const schema = gql`
  type Commentary {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!
    start: Int!
    length: Int!
    text: String!
    audio: [Audio!]!
  }

  enum LyricSectionType {
    VERSE
    CHORUS
  }

  type LyricSection {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!
    type: LyricSectionType!
    text: String!
    sortOrder: Int!
    commentary: [Commentary!]!
  }

  type Mutation {
    updateLyrics(songId: UUID!, input: JSONObject!): JSONObject!
      @requireAuth(roles: ["ARTIST", "ADMIN"])
  }
`
