export const schema = gql`
  enum ProjectFeedEventType {
    CREATE
    UPDATE
  }

  type ProjectFeedEvent {
    id: UUID!
    updatedAt: DateTime!
    artist: Artist!
    song: Song!
    post: Post
    track: Track
    eventType: ProjectFeedEventType!
  }

  type ProjectFeedEventEdge {
    node: ProjectFeedEvent!
    cursor: String!
  }

  type ProjectFeedEventConnection {
    pageInfo: PageInfo!
    edges: [ProjectFeedEventEdge!]!
    totalCount: Int!
  }
`
