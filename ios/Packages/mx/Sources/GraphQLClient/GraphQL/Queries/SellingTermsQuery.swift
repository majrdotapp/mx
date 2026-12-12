import Foundation
import Models
import SwiftGraphQL

public extension SellingTerms {
  static var query: Selection<SellingTerms, Objects.Query> = Selection<SellingTerms, Objects.Query> {
    try $0.sellingTerms(selection: Selection<SellingTerms, Objects.SellingTerms> {
      // artistShare is a fraction (0.8), computed by the same fee policy that
      // pays the artist.
      SellingTerms(artistShareFraction: try $0.artistShare())
    })
  }
}
