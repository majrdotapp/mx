import Models
import XCTest

@testable import iOS

/// The feed_open_song payload. The PostHog funnel joins on song_id and splits
/// on tag, so both must be present and must say what the card said.
final class DiscoverViewTests: XCTestCase {
  private func card(requiresEntitlement: Bool, userHasEntitlement: Bool) -> FeedPost {
    let song = Song.fixture(
      title: "Lantern",
      requiresEntitlement: requiresEntitlement,
      userHasEntitlement: userHasEntitlement
    )
    return FeedPost(post: .fixture(), song: song, artist: .fixture())
  }

  func testOpenSongPropertiesCarryTheJoinKeysAndTheTag() {
    let post = card(requiresEntitlement: true, userHasEntitlement: false)

    let properties = DiscoverView.openSongProperties(post: post, song: post.song, method: "swipe")

    XCTAssertEqual(properties["song_id"] as? String, post.song.id.uuidString)
    XCTAssertEqual(properties["post_id"] as? String, post.id.uuidString)
    XCTAssertEqual(properties["artist_id"] as? String, post.artist.id.uuidString)
    XCTAssertEqual(properties["tag"] as? String, "locked")
    XCTAssertEqual(properties["method"] as? String, "swipe")
  }

  func testOpenSongPropertiesReportOwned() {
    let post = card(requiresEntitlement: true, userHasEntitlement: true)

    let properties = DiscoverView.openSongProperties(post: post, song: post.song, method: "tap")

    XCTAssertEqual(properties["tag"] as? String, "owned")
  }
}
