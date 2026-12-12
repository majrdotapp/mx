import Foundation

/// The prices an artist can pick when they sell an item from the share sheet.
/// Held as whole cents and divided into Decimal, so each preset is exact; a
/// Double literal such as 0.99 is not.
public enum SellPrice {
  public static let presets: [Decimal] = [99, 199, 299, 499, 999].map { Decimal($0) / 100 }

  /// The price set when the artist turns Sell on.
  public static let defaultPrice = Decimal(199) / 100
}

/// What an artist keeps from a sale, from the API's `sellingTerms`.
public struct SellingTerms: Equatable {
  /// A fraction, not a percentage: 0.8 means the artist keeps 80% after fees.
  public let artistShareFraction: Double

  public init(artistShareFraction: Double) {
    self.artistShareFraction = artistShareFraction
  }
}
