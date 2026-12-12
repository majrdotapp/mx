export const schema = gql`
  input CompleteArtistSignupInput {
    artist: String!
    email: String
  }

  type Mutation {
    """
    Elevates the calling account to ARTIST by provisioning its artist. The
    verified phone comes from the session (stamped from the identity claim at
    provisioning), never from the input.
    """
    completeArtistSignup(input: CompleteArtistSignupInput!): User! @requireAuth
  }
`
