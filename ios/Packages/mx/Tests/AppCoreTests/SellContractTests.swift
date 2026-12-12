import Foundation
import GraphQL
import GraphQLClient
import Models
import SwiftGraphQL
import XCTest

/// What the share sheet sends when an artist sells an item.
///
/// A nil price must send the same request a free item always sent. A price
/// must send tier PAID with the exact amount, because the server records the
/// sale price from it.
final class SellContractTests: XCTestCase {
  /// The variables as the JSON body the server receives. The create input
  /// travels as one variable, so its fields appear here only when present.
  private func variablesJSON(_ args: ExecutionArgs) throws -> String {
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys
    return try XCTUnwrap(String(data: encoder.encode(args.variables), encoding: .utf8))
  }

  private func trackJSON(price: Decimal?) throws -> String {
    try variablesJSON(Track.create(
      songID: UUID(),
      title: "Take",
      caption: "",
      trackType: .voiceMemo,
      uploadID: UUID(),
      price: price
    ).encode())
  }

  private func postJSON(price: Decimal?) throws -> String {
    try variablesJSON(Post.create(
      songID: UUID(),
      artistID: UUID(),
      caption: "",
      uploadIDs: [UUID()],
      price: price
    ).encode())
  }

  func testFreeItemSendsNeitherTierNorPrice() throws {
    for json in [try trackJSON(price: nil), try postJSON(price: nil)] {
      XCTAssertFalse(json.contains("\"tier\""), json)
      XCTAssertFalse(json.contains("\"price\""), json)
    }
  }

  func testPricedItemSendsPaidTierAndExactPrice() throws {
    let price = Decimal(299) / 100

    for json in [try trackJSON(price: price), try postJSON(price: price)] {
      XCTAssertTrue(json.contains("\"tier\":\"PAID\""), json)
      XCTAssertTrue(json.contains("\"price\":2.99"), json)
      XCTAssertFalse(json.contains("2.9899"), json)
      XCTAssertFalse(json.contains("2.9900"), json)
    }
  }

  func testPresetsAreExactCents() {
    XCTAssertEqual(
      SellPrice.presets.map(\.description),
      ["0.99", "1.99", "2.99", "4.99", "9.99"]
    )
    // The price Picker shows nothing for a selection that is not one of its tags.
    XCTAssertTrue(SellPrice.presets.contains(SellPrice.defaultPrice))
  }
}
