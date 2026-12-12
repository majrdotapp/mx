import Foundation
import Models

/// The mono kind line over each card: `VIDEO · POSTED 2D AGO`,
/// `PHOTO 1/3 · POSTED 5H AGO`. Uppercase, short units, no "ago" arithmetic in
/// the view.
public enum FeedLabels {
  /// "2D", "5H", "3W". The largest unit that is at least one. Never zero:
  /// a post from a few seconds ago reads "1M".
  public static func age(since date: Date, now: Date = Date()) -> String {
    let seconds = max(0, Int(now.timeIntervalSince(date)))
    let minute = 60
    let hour = 60 * minute
    let day = 24 * hour
    let week = 7 * day
    let year = 365 * day

    switch seconds {
    case ..<hour: return "\(max(1, seconds / minute))M"
    case ..<day: return "\(seconds / hour)H"
    case ..<week: return "\(seconds / day)D"
    case ..<year: return "\(seconds / week)W"
    default: return "\(seconds / year)Y"
    }
  }

  /// The whole kind line for `post`, with `photoIndex` the zero-based photo on
  /// screen.
  public static func kind(for post: FeedPost, photoIndex: Int = 0, now: Date = Date()) -> String {
    let posted = "POSTED \(age(since: post.post.createdAt, now: now)) AGO"
    switch post.media {
    case .video:
      return "VIDEO · \(posted)"
    case let .images(images) where images.count > 1:
      return "PHOTO \(min(photoIndex, images.count - 1) + 1)/\(images.count) · \(posted)"
    case .images, .none:
      return "PHOTO · \(posted)"
    }
  }

  /// The card's commerce tag: what this song means for the fan's wallet.
  public enum Tag: Equatable {
    /// The fan bought it. Teal: "yours".
    case owned
    /// The song itself is paid and not owned. The view shows the price.
    case locked
    /// The song is free or owned, and sells paid posts or tracks.
    case extras
    case none

    /// For analytics: a stable lowercase name.
    public var name: String {
      switch self {
      case .owned: return "owned"
      case .locked: return "locked"
      case .extras: return "extras"
      case .none: return "none"
      }
    }
  }

  /// Owned wins, then a locked song, then extras.
  ///
  /// Extras come from `Song.hasPaidExtras`, a catalogue fact. Not from
  /// `premiumPosts`/`premiumTracks`: those hold only owned items, so they are
  /// empty for exactly the fans the tag is for. An owner of the song still
  /// sees OWNED, since the song tag outranks extras they may already have.
  public static func tag(for post: FeedPost) -> Tag {
    let song = post.song
    if song.requiresEntitlement, song.userHasEntitlement == true { return .owned }
    if song.requiresPurchase { return .locked }
    if post.hasExtras { return .extras }
    return .none
  }
}
