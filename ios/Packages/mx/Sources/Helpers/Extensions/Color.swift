import Foundation
import SwiftUI

public extension Color {
  init(hex: UInt, alpha: Double = 1) {
    self.init(
      .sRGB,
      red: Double((hex >> 16) & 0xFF) / 255,
      green: Double((hex >> 08) & 0xFF) / 255,
      blue: Double((hex >> 00) & 0xFF) / 255,
      opacity: alpha
    )
  }

  /// The MX accent. It means "now, yours, go": the current track, owned
  /// content, and the primary button. Put black text on it, never white —
  /// black passes contrast at about 9:1, white fails. The same value is the
  /// app's `AccentColor` in dark mode and `--mx-accent` on getmx.app.
  static let mxAccent = Color(hex: 0x07BEB7)

  static let green500 = Color(hex: 0x3DC242)

  static let purple100 = Color(hex: 0x5B2EB7)

  static let gray300 = Color(hex: 0xCBD5E1)
  static let gray400 = Color(hex: 0x94A3B8)
  static let gray500 = Color(hex: 0x64748B)
  static let gray600 = Color(hex: 0x757575)
}
