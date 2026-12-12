export const schema = gql`
  type Upload {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!

    status: UploadStatus!
    filename: String!
    fileExtension: String!
    contentType: String!
    sourcePath: String!
    uploadUrl: String!
    error: String

    user: User
  }

  enum UploadStatus {
    PENDING
    UPLOADED
    PROCESSING
    PROCESSED
    FAILED
  }

  input UploadInput {
    filename: String!
    fileExtension: String!
    contentType: String!
    sourcePath: String!
  }

  type Mutation {
    # ADMIN/ARTIST, not any signed-in user. Every consumer of an upload —
    # createPost, createTrack, setCoverMedia — already requires artist
    # membership, so a fan's upload could never be attached to anything. What it
    # could do is mint presigned S3 PUTs and encoding jobs: storage and compute
    # spend with no ceiling, from any account that can sign up.
    createUploads(input: [UploadInput!]!): [Upload!]!
      @requireAuth(roles: ["ADMIN", "ARTIST"])
    deleteUpload(id: UUID!): Boolean @requireAuth
  }
`
