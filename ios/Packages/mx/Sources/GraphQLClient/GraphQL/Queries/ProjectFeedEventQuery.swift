import Foundation
import Models
import SwiftGraphQL

public extension ProjectFeedEvent {
  static var selection: Selection<ProjectFeedEvent, Objects.ProjectFeedEvent> =
    Selection<ProjectFeedEvent, Objects.ProjectFeedEvent> {
    let id = try $0.id()
    let updatedAt = try $0.updatedAt()
    let eventType = try $0.eventType()

    let song = try $0.song(selection: Selection<Song, Objects.Song> {
      try Song(
        id: $0.id(),
        title: $0.title(),
        slug: $0.slug()
      )
    })

    let post = try $0.post(
      selection: Selection<Post, Objects.Post> {
        try Post(
          id: $0.id(),
          caption: $0.caption(),
          images: $0.images(selection: MXImage.selection.list),
          videos: $0.videos(selection: MXVideo.selection.list)
        )
      }.nullable
    )

    let track = try $0.track(
      selection: Selection<Track, Objects.Track> {
        try Track(
          id: $0.id(),
          title: $0.title(),
          caption: $0.caption()
        )
      }.nullable
    )

    return ProjectFeedEvent(
      id: id,
      updatedAt: updatedAt,
      song: song,
      post: post,
      track: track,
      eventType: ProjectFeedEventType(rawValue: eventType.rawValue) ?? .create
    )
  }

  static var paginated: Selection<Connection<ProjectFeedEvent>, Objects.ProjectFeedEventConnection> =
    Selection<Connection<ProjectFeedEvent>, Objects.ProjectFeedEventConnection> {
    let edges = try $0.edges(selection: Selection<Edge<ProjectFeedEvent>, Objects.ProjectFeedEventEdge> {
      let node = try $0.node(selection: ProjectFeedEvent.selection)
      let cursor = try $0.cursor()
      return Edge(node: node, cursor: cursor)
    }.list)

    let pageInfo = try $0.pageInfo(selection: Selection<PageInfo, Objects.PageInfo> {
      let hasNextPage = try $0.hasNextPage()
      let endCursor = try $0.endCursor()
      return PageInfo(hasNextPage: hasNextPage, endCursor: endCursor)
    })

    let totalCount = try $0.totalCount()

    return Connection(
      edges: edges,
      pageInfo: pageInfo,
      totalCount: totalCount
    )
  }
}
