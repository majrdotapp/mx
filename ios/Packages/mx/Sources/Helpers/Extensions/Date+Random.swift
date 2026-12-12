import Foundation

public extension Date {
  static func random(from: Date, to: Date) -> Date {
    let interval = to.timeIntervalSince(from)
    let randomInterval = TimeInterval(arc4random_uniform(UInt32(interval)))
    return from.addingTimeInterval(randomInterval)
  }

  static func random() -> Date {
    let interval = TimeInterval(60 * 60 * 24 * 365.25) // 1 year
    let randomInterval = TimeInterval.random(in: 0 ..< interval)
    return Date().addingTimeInterval(-randomInterval)
  }
}
