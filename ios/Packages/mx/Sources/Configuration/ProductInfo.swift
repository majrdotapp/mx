import Foundation

/// Product metadata seam.
///
/// `internalProductID` is permanent: it is the shared-identity `product_access`
/// key and the analytics continuity id. It never changed at the brand
/// milestone and never will. Display values changed again later: the
/// product is `MX` (pronounced "mix") — canonically all-uppercase, in prose
/// and in UI; the full legal name is `majr MX` and is used only where legally
/// required.
///
/// Lowercase `mx` is never the brand. It must stay lowercase wherever an
/// identifier is lowercase by convention regardless of brand, and recasing
/// one of these breaks something: the bundle id family (`app.majr.mx`,
/// `group.app.majr.mx`, `merchant.app.majr.mx`; a fork changes these once, with
/// the rebrand skill) and file paths (`Packages/mx`, the generated
/// `mx.xcodeproj`). The Swift module `MX` and the `MX*` model types were
/// already uppercase and now agree with the brand.
public enum ProductInfo {
  /// Permanent internal product identifier. Never rename.
  public static let internalProductID = "majr"

  /// Customer-facing product name. Canonically all-uppercase.
  ///
  /// The installed-app Home Screen label (`CFBundleDisplayName` in
  /// `project.yml`) carries the same value; it is build-time Info.plist
  /// configuration, never rendered by code, so it is deliberately not read
  /// from here.
  public static let displayName = "MX"

  /// The shared MAJR platform account brand (unchanged at the rename).
  public static let accountName = "MAJR Account"

  /// Customer-facing support name. Changes with `displayName`.
  public static let supportName = "MX"
}
