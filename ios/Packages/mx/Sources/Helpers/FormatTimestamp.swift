import Foundation

/// Formats a duration in seconds as "mm:ss". The single shared copy — the
/// per-target copies had already drifted on the nil case, so callers choose
/// their placeholder explicitly.
public func formatTimestamp(_ timestamp: Double?, placeholder: String = "") -> String {
  guard let timestamp, !timestamp.isNaN else {
    return placeholder
  }

  let minutes = Int(timestamp / 60)
  let secondsLeft = Int(timestamp - Double(minutes * 60))

  return "\(String(format: "%02d", minutes)):\(String(format: "%02d", secondsLeft))"
}
