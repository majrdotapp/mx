import MediaPlayers
import Models
import XCTest

/// Replacing the main player while the old one has no other owner.
///
/// This is the crash from moving between songs in Discover: the setter
/// dropped the old player's last reference inside its own write access, the
/// old player's deinit paused, the pause read `mainAudioPlayer`, and the
/// runtime aborted with "Fatal access conflict detected". Debug builds check
/// exclusivity, so before the fix this test aborts rather than fails.
final class MainAudioPlayerSwapTests: XCTestCase {
  private func makePlayer(_ title: String) -> MainAudioPlayer {
    MainAudioPlayer(artist: .fixture(), song: .fixture(title: title))
  }

  override func tearDown() {
    AudioManager.shared.mainAudioPlayer = nil
    super.tearDown()
  }

  func testReplacingTheMainPlayerFreesTheOldOneWithoutAConflict() {
    var first: MainAudioPlayer? = makePlayer("first")
    weak var released = first
    AudioManager.shared.mainAudioPlayer = first
    first = nil

    // The manager now holds the only reference, so this assignment frees
    // the old player.
    let second = makePlayer("second")
    AudioManager.shared.mainAudioPlayer = second

    XCTAssertNil(released, "The old player must be freed, not leaked")
    XCTAssertTrue(AudioManager.shared.mainAudioPlayer === second)
  }

  func testClearingTheMainPlayerFreesItWithoutAConflict() {
    var only: MainAudioPlayer? = makePlayer("only")
    weak var released = only
    AudioManager.shared.mainAudioPlayer = only
    only = nil

    AudioManager.shared.mainAudioPlayer = nil

    XCTAssertNil(released)
    XCTAssertNil(AudioManager.shared.mainAudioPlayer)
  }
}
