import Models
import XCTest

@testable import AppCore

/// The player cache's observable surface.
///
/// Scope note: the demand counting behind `demandPrefetch` / `cancelPrefetch`
/// / `retireDemand` is the subtle part of this type, and it is deliberately
/// not tested here — `prefetchDemand` and `assetCache` are `private`, which
/// `@testable` does not reach, and nothing in the public API reports whether
/// an asset entry survived a cancel. Covering it needs a read-only accessor on
/// the cache; that is a product change worth making on purpose, not smuggling
/// into a test PR. What follows is what can be asserted honestly today.
@MainActor
final class VideoPlayerCacheTests: XCTestCase {
  func testGetPlayerReturnsTheSameInstanceForTheSameVideo() {
    let cache = VideoPlayerCache()
    let video = MXVideo.fixture()

    let first = cache.getPlayer(forItem: video)
    let second = cache.getPlayer(forItem: video)

    XCTAssertNotNil(first)
    XCTAssertTrue(
      first === second,
      "A second request for the same URL must reuse the player, not build a rival one"
    )
  }

  /// Keyed by URL, not by model identity — two records pointing at the same
  /// media are the same playback.
  func testPlayersAreKeyedByURLRatherThanByVideoIdentity() {
    let cache = VideoPlayerCache()
    let path = "mx/test/encoded/video/shared/playlist.m3u8"
    let one = MXVideo.fixture(path: path)
    let two = MXVideo.fixture(path: path)

    XCTAssertNotEqual(one.id, two.id)
    XCTAssertTrue(cache.getPlayer(forItem: one) === cache.getPlayer(forItem: two))
  }

  func testDistinctVideosGetDistinctPlayers() {
    let cache = VideoPlayerCache()
    let first = MXVideo.fixture(path: "mx/test/encoded/video/first/playlist.m3u8")
    let second = MXVideo.fixture(path: "mx/test/encoded/video/second/playlist.m3u8")

    XCTAssertFalse(cache.getPlayer(forItem: first) === cache.getPlayer(forItem: second))
  }

  func testStoredPlayersComeBackByKey() {
    let cache = VideoPlayerCache()
    let video = MXVideo.fixture()
    guard let url = video.url else { return XCTFail("Fixture video should resolve a URL") }

    XCTAssertNil(cache.value(forKey: url.absoluteString))

    let player = cache.getPlayer(forItem: video)

    XCTAssertTrue(cache.value(forKey: url.absoluteString) === player)
  }

  /// Retiring or cancelling demand that was never taken must be a no-op rather
  /// than a crash or a negative count — controllers settle records on paths
  /// that did not necessarily increment.
  func testUnbalancedDemandCallsAreHarmless() {
    let cache = VideoPlayerCache()
    let video = MXVideo.fixture()

    cache.retireDemand(forItem: video)
    cache.cancelPrefetch(forItem: video)
    cache.retireDemand(forItem: video)

    XCTAssertNotNil(
      cache.getPlayer(forItem: video),
      "The cache must still serve players after unbalanced bookkeeping"
    )
  }

  func testWarmingAnAssetDoesNotBlockPlayerCreation() {
    let cache = VideoPlayerCache()
    let video = MXVideo.fixture()

    cache.prefetchAsset(forItem: video)

    XCTAssertNotNil(cache.getPlayer(forItem: video))
  }
}
