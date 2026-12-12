import Foundation

/// The arithmetic of a cassette, for the Listen reels and the Now Playing hubs.
/// Kept free of SwiftUI so it can be tested on its own.
public enum Tape {
  /// One full turn of a reel moves the tape this many seconds.
  public static let secondsPerTurn: Double = 30

  /// Seconds between scrub detents. Every third one lands on a 15-second
  /// mark, which matches the old ±15 buttons and gets a firmer tick.
  public static let detentSeconds: Double = 5

  /// Seconds per turn for the fast wind that shows audio is loading.
  public static let windPeriod: Double = 0.7

  /// How full each reel is, from 0 (bare hub) to 1 (full pack), at `progress`
  /// through the track. The supply reel empties as the take-up reel fills.
  public static func packs(progress: Double) -> (supply: Double, takeUp: Double) {
    let p = clamp(progress)
    return (1 - p, p)
  }

  /// Seconds per turn for each reel at `progress`. A reel turns faster the
  /// less tape it carries, so the nearly empty take-up reel turns fastest at
  /// the start and the speeds swap by the end. The values bracket the Splash's
  /// 3.6s and 2.6s.
  public static func periods(progress: Double) -> (supply: Double, takeUp: Double) {
    let p = clamp(progress)
    return (3.8 - 1.2 * p, 2.6 + 1.2 * p)
  }

  /// The tape position after turning a reel `degrees` from `start` seconds.
  /// Clockwise (positive) moves forward. Clamped to the track.
  public static func position(start: Double, turnedBy degrees: Double, duration: Double) -> Double {
    let moved = start + degrees / 360 * secondsPerTurn
    return min(max(moved, 0), max(duration, 0))
  }

  /// The detent a drag lands on when it moves from `from` to `to` seconds,
  /// or nil when it crosses none. `isMajor` marks a 15-second mark.
  public static func detentCrossed(from: Double, to: Double) -> (index: Int, isMajor: Bool)? {
    let before = Int((from / detentSeconds).rounded(.down))
    let after = Int((to / detentSeconds).rounded(.down))
    guard before != after else { return nil }
    // Moving backward, the detent crossed is the one we left, not the one we
    // landed under.
    let index = after > before ? after : before
    return (index, index % 3 == 0)
  }

  /// Spoken position for VoiceOver: "1 minute 12 seconds of 3 minutes 41 seconds".
  public static func spoken(_ seconds: Double, of duration: Double?) -> String {
    let here = spoken(seconds)
    guard let duration, duration.isFinite, duration > 0 else { return here }
    return "\(here) of \(spoken(duration))"
  }

  private static func spoken(_ seconds: Double) -> String {
    let total = seconds.isFinite ? max(Int(seconds.rounded(.down)), 0) : 0
    let m = total / 60
    let s = total % 60
    return "\(m) minute\(m == 1 ? "" : "s") \(s) second\(s == 1 ? "" : "s")"
  }

  private static func clamp(_ value: Double) -> Double {
    guard value.isFinite else { return 0 }
    return min(max(value, 0), 1)
  }
}
