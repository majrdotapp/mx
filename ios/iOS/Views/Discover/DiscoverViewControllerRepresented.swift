import Discover
import Models
import SwiftUI

@MainActor
struct DiscoverViewControllerRepresented: UIViewControllerRepresentable {
  let feed: DiscoverFeedViewModel
  @Binding var displayedPost: FeedPost?
  /// True while something covers the feed, such as search. The video pauses.
  var isPaused: Bool
  let onOpenSong: @MainActor (FeedPost) async -> Void
  let onOpenArtist: @MainActor (FeedPost) -> Void

  func makeUIViewController(context: Context) -> DiscoverViewController {
    DiscoverViewController(
      feed: feed,
      displayedPost: $displayedPost,
      onOpenSong: onOpenSong,
      onOpenArtist: onOpenArtist
    )
  }

  func updateUIViewController(_ viewController: DiscoverViewController, context: Context) {
    viewController.isPaused = isPaused
  }
}
