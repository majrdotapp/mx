import Foundation
import Models

/// The Discover feed: random posts from every artist.
///
/// `seed` fixes the order. The same seed and cursor always return the same
/// page, so paging never repeats or skips a post. A new seed is a new shuffle.
public protocol PostFeedRepository {
  /// One page, or nil when the request failed.
  func fetch(seed: Double, first: Int, after: String?) async -> Connection<FeedPost>?
}
