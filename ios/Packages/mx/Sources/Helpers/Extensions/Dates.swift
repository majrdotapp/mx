import Foundation

public extension ISO8601DateFormatter {
  convenience init(_ formatOptions: Options) {
    self.init()
    self.formatOptions = formatOptions
  }
}

public extension Formatter {
  static let iso8601withFractionalSeconds = ISO8601DateFormatter([.withInternetDateTime, .withFractionalSeconds])
}

public extension Date {
  var iso8601withFractionalSeconds: String { return Formatter.iso8601withFractionalSeconds.string(from: self) }

  // DateFormatter construction is expensive and these calls sit in list rows.
  // Cache one formatter per format string; the lock serializes cache access.
  private static var cachedFormatters: [String: DateFormatter] = [:]
  private static let cachedFormattersLock = NSLock()

  func formatted(with format: String) -> String {
    Date.cachedFormattersLock.lock()
    defer { Date.cachedFormattersLock.unlock() }

    let formatter: DateFormatter
    if let cached = Date.cachedFormatters[format] {
      formatter = cached
    } else {
      formatter = DateFormatter()
      formatter.dateFormat = format
      // Autoupdating values track system locale/time-zone changes (travel,
      // Settings edits) that a per-call formatter used to pick up implicitly.
      formatter.locale = .autoupdatingCurrent
      formatter.timeZone = .autoupdatingCurrent
      Date.cachedFormatters[format] = formatter
    }

    return formatter.string(from: self)
  }
}

public extension String {
  var iso8601withFractionalSeconds: Date? { return Formatter.iso8601withFractionalSeconds.date(from: self) }
}

public extension JSONDecoder.DateDecodingStrategy {
  static let iso8601withFractionalSeconds = custom {
    let container = try $0.singleValueContainer()
    let string = try container.decode(String.self)
    guard let date = Formatter.iso8601withFractionalSeconds.date(from: string) else {
      throw DecodingError.dataCorruptedError(in: container,
                                             debugDescription: "Invalid date: " + string)
    }
    return date
  }
}

public extension JSONEncoder.DateEncodingStrategy {
  static let iso8601withFractionalSeconds = custom {
    var container = $1.singleValueContainer()
    try container.encode(Formatter.iso8601withFractionalSeconds.string(from: $0))
  }
}

public extension Date {
  init(dateString: String) {
    let dateStringFormatter = DateFormatter()
    dateStringFormatter.dateFormat = "yyyy-MM-dd"
    dateStringFormatter.locale = NSLocale(localeIdentifier: "en_US_POSIX") as Locale
    let date = dateStringFormatter.date(from: dateString)!
    self.init(timeInterval: 0, since: date)
  }
}
