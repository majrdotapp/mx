import Foundation

/// One card in the Discover feed: a post, the song it belongs to, and that
/// song's artist.
///
/// Three values side by side, not a `song` field on `Post`: `Song` already
/// holds `[Post]`, and a struct cannot contain itself, even through an
/// optional. In C terms this is a struct of three structs, not a node with a
/// pointer back to its parent.
///
/// `song` and `artist` are lean. The feed query selects only what the card
/// draws (title, cover, name), so `song.tracks` and `artist.songs` are empty.
/// Listen and the artist profile load the full records when they open.
public struct FeedPost: Equatable, Hashable, Identifiable {
  public let post: Post
  public let song: Song
  public let artist: Artist
  /// The song sells paid posts or tracks, whether or not the fan owns them
  /// (`Song.hasPaidExtras` on the API). The feed shows only free posts, so
  /// this is how a card tells a fan there is more to buy.
  public let hasExtras: Bool

  public var id: UUID { post.id }

  public init(post: Post, song: Song, artist: Artist, hasExtras: Bool = false) {
    self.post = post
    self.song = song
    self.artist = artist
    self.hasExtras = hasExtras
  }

  /// The same card with its song marked owned. A purchase unlocks the song,
  /// and the card's tag must say so without waiting for a refresh.
  public func purchased() -> FeedPost {
    var song = song
    song.userHasEntitlement = true
    return FeedPost(post: post, song: song, artist: artist, hasExtras: hasExtras)
  }

  /// The post's public link. Routing opens it in the app; the App Clip opens
  /// its song for anyone without the app. Nil when a slug is not URL-safe.
  public var shareURL: URL? {
    URL(string: "https://getmx.app/\(artist.slug)/\(song.slug)/posts/\(post.id.uuidString.lowercased())")
  }

  /// What the card shows, in order. A video post shows its first video; a
  /// photo post shows every photo, one per tap.
  public enum Media: Equatable {
    case video(MXVideo)
    case images([MXImage])
    case none
  }

  public var media: Media {
    if let video = post.video ?? post.videos.first {
      return .video(video)
    }
    let images = post.images.isEmpty ? [post.image].compactMap { $0 } : post.images
    return images.isEmpty ? .none : .images(images)
  }

  /// The still to show while a video buffers, or the first photo.
  public var posterImage: MXImage? {
    switch media {
    case let .video(video): return video.poster
    case let .images(images): return images.first
    case .none: return song.coverImage ?? artist.coverImage
    }
  }

  // Identity is the post. Two loads of the same post are the same card even
  // when a field changed, which is what a diffable data source needs.
  public static func == (lhs: FeedPost, rhs: FeedPost) -> Bool {
    lhs.post.id == rhs.post.id
  }

  public func hash(into hasher: inout Hasher) {
    hasher.combine(post.id)
  }
}
