import Foundation

public struct ProjectFeedEvent: Equatable, Identifiable {
  public static func == (lhs: ProjectFeedEvent, rhs: ProjectFeedEvent) -> Bool {
    lhs.id == rhs.id
  }

  public let id: UUID
  public let updatedAt: Date

  public let song: Song
  public let post: Post?
  public let track: Track?
  public let eventType: ProjectFeedEventType

  public var description: String? {
    if let track = track,
       !track.title.isEmpty
    {
      return track.title
    }

    return nil
  }

  public var previewImage: MXImage? {
    if let post = post {
      return post.images.first ?? post.videos.first?.poster
    }

    return nil
  }

  public var mediaCount: Int {
    let imageCount = post?.images.count ?? 0
    let videoCount = post?.videos.count ?? 0
    return imageCount + videoCount
  }

  public init(id: UUID, updatedAt: Date, song: Song, post: Post?, track: Track?, eventType: ProjectFeedEventType) {
    self.id = id
    self.updatedAt = updatedAt
    self.song = song
    self.post = post
    self.track = track
    self.eventType = eventType
  }
}

public extension ProjectFeedEvent {
  struct Song {
    public let id: UUID
    public let title: String
    public let slug: String

    public init(id: UUID, title: String, slug: String) {
      self.id = id
      self.title = title
      self.slug = slug
    }
  }
}

public extension ProjectFeedEvent {
  struct Post {
    public let id: UUID
    public let caption: String
    public let images: [MXImage]
    public let videos: [MXVideo]

    public init(id: UUID, caption: String, images: [MXImage], videos: [MXVideo]) {
      self.id = id
      self.caption = caption
      self.images = images
      self.videos = videos
    }
  }
}

public extension ProjectFeedEvent {
  struct Track {
    public let id: UUID
    public let title: String
    public let caption: String

    public init(id: UUID, title: String, caption: String) {
      self.id = id
      self.title = title
      self.caption = caption
    }
  }
}

public extension ProjectFeedEvent {
  enum ProjectFeedEventType: String, Codable {
    case create = "CREATE"
    case update = "UPDATE"
  }
}
