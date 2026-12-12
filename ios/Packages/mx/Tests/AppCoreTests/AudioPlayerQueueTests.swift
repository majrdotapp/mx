import AVFoundation
import MediaPlayers
import XCTest

/// Picking a track by URL, from the Listen stepper or a Tracks row, must
/// leave the masters after it queued in order.
final class AudioPlayerQueueTests: XCTestCase {
  private let urls = ["a", "b", "c"].map { URL(fileURLWithPath: "/tmp/\($0).m4a") }

  private func queuedURLs(_ player: AudioPlayer) -> [URL?] {
    player.player.items().map { ($0.asset as? AVURLAsset)?.url }
  }

  func testSteppingBackToAnEarlierMasterKeepsTheRestInOrder() {
    let player = AudioPlayer(urls: urls)
    player.playItem(with: urls[1])
    XCTAssertEqual(queuedURLs(player), [urls[1], urls[2]])

    player.playItem(with: urls[0])

    // The splice this replaces left A, C, B, and B never played.
    XCTAssertEqual(queuedURLs(player), urls)
  }

  func testNonMasterPlaysAheadOfTheMasterContinuation() {
    let player = AudioPlayer(urls: urls)
    let memo = URL(fileURLWithPath: "/tmp/memo.m4a")

    player.playItem(with: memo)

    XCTAssertEqual(queuedURLs(player).first, memo)
    XCTAssertEqual(Array(queuedURLs(player).dropFirst()), [urls[1], urls[2], urls[0]])
  }
}
