import CoreText
import SwiftUI

/// Geist Mono, the MX face for machine numbers: timecodes, track numbers,
/// counts, and kind labels. The same face sets those on getmx.app. All other
/// text stays SF Pro.
///
/// The font ships inside this package, not the app, so `Info.plist`'s
/// `UIAppFonts` cannot list it. Call `register()` once at launch instead.
public enum BrandFont {
  static let monoFamily = "Geist Mono"

  @MainActor private static var isRegistered = false

  @MainActor
  public static func register() {
    guard !isRegistered,
          let url = Bundle.module.url(forResource: "GeistMono-VariableFont_wght", withExtension: "ttf")
    else { return }

    isRegistered = true
    // Failure leaves Font.mono on its system fallback, which is still legible,
    // so there is nothing to recover; a missing glyph face is not worth a crash.
    CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
  }
}

public extension Font {
  /// Geist Mono at `size`, scaled with Dynamic Type like `textStyle`.
  /// Falls back to the system font if `BrandFont.register()` has not run,
  /// for example in a package preview.
  static func mono(
    _ size: CGFloat,
    weight: Font.Weight = .regular,
    relativeTo textStyle: Font.TextStyle = .body
  ) -> Font {
    .custom(BrandFont.monoFamily, size: size, relativeTo: textStyle).weight(weight)
  }
}
