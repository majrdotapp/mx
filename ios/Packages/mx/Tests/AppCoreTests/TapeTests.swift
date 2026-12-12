import Helpers
import XCTest

/// The cassette arithmetic behind the Listen reels: how full each reel is,
/// how fast it turns, where a turn of the reel moves the tape, and when a
/// scrub crosses a detent.
final class TapeTests: XCTestCase {
  func testPacksTradeTapeFromSupplyToTakeUp() {
    XCTAssertEqual(Tape.packs(progress: 0).supply, 1)
    XCTAssertEqual(Tape.packs(progress: 0).takeUp, 0)
    XCTAssertEqual(Tape.packs(progress: 0.25).supply, 0.75)
    XCTAssertEqual(Tape.packs(progress: 1).takeUp, 1)
  }

  func testPacksClampBadProgress() {
    // An unloaded item reports NaN; a late time update can overshoot 1.
    XCTAssertEqual(Tape.packs(progress: .nan).supply, 1)
    XCTAssertEqual(Tape.packs(progress: 1.2).takeUp, 1)
    XCTAssertEqual(Tape.packs(progress: -0.1).takeUp, 0)
  }

  func testTakeUpTurnsFasterAtStartAndSpeedsSwapByEnd() {
    let start = Tape.periods(progress: 0)
    XCTAssertLessThan(start.takeUp, start.supply)

    let end = Tape.periods(progress: 1)
    XCTAssertGreaterThan(end.takeUp, end.supply)
  }

  func testClockwiseTurnMovesForwardOneTurnPerThirtySeconds() {
    XCTAssertEqual(Tape.position(start: 60, turnedBy: 360, duration: 200), 90)
    XCTAssertEqual(Tape.position(start: 60, turnedBy: -180, duration: 200), 45)
  }

  func testTurnClampsToTheTrack() {
    XCTAssertEqual(Tape.position(start: 10, turnedBy: -720, duration: 200), 0)
    XCTAssertEqual(Tape.position(start: 190, turnedBy: 720, duration: 200), 200)
  }

  func testDetentEveryFiveSecondsWithMajorOnFifteen() {
    XCTAssertNil(Tape.detentCrossed(from: 11, to: 14))

    let minor = Tape.detentCrossed(from: 9, to: 11)
    XCTAssertEqual(minor?.index, 2)
    XCTAssertEqual(minor?.isMajor, false)

    let major = Tape.detentCrossed(from: 14, to: 16)
    XCTAssertEqual(major?.index, 3)
    XCTAssertEqual(major?.isMajor, true)
  }

  func testDetentBackwardReportsTheMarkCrossed() {
    // Scrubbing back from 16 to 14 crosses the 15-second mark, the same one
    // as going forward, so the firm tick lands in both directions.
    let back = Tape.detentCrossed(from: 16, to: 14)
    XCTAssertEqual(back?.index, 3)
    XCTAssertEqual(back?.isMajor, true)
  }

  func testSpokenPositionForVoiceOver() {
    XCTAssertEqual(Tape.spoken(72, of: 221), "1 minute 12 seconds of 3 minutes 41 seconds")
    XCTAssertEqual(Tape.spoken(61, of: nil), "1 minute 1 second")
    XCTAssertEqual(Tape.spoken(.nan, of: 60), "0 minutes 0 seconds of 1 minute 0 seconds")
  }
}
