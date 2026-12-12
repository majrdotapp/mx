import XCTest

@testable import Purchasing

/// The product lookup ties a song's server-side USD price to a StoreKit
/// product through the cents suffix of the product id
/// (`app.majr.songstory_699` ⇔ $6.99). These tests pin both halves of that
/// convention; `Product` itself cannot be constructed in a unit test.
final class StoreProductLookupTests: XCTestCase {
  func testProductIDCentsParsing() {
    XCTAssertEqual(Store.usdCents(inProductID: "app.majr.songstory_699"), 699)
    XCTAssertEqual(Store.usdCents(inProductID: "app.majr.btsalbum_1299"), 1299)
  }

  func testProductIDWithoutCentsSuffixParsesAsNil() {
    XCTAssertNil(Store.usdCents(inProductID: "app.majr.songstory"))
    XCTAssertNil(Store.usdCents(inProductID: "app.majr.songstory_"))
  }

  func testPriceToCents() {
    XCTAssertEqual(Store.usdCents(forPrice: Decimal(string: "6.99")!), 699)
    XCTAssertEqual(Store.usdCents(forPrice: Decimal(string: "12.99")!), 1299)
    XCTAssertEqual(Store.usdCents(forPrice: Decimal(string: "5")!), 500)
  }

  /// The round trip the purchase path depends on: a server price finds
  /// exactly its own product id, and similar prices do not collide.
  func testPriceMatchesItsProductIDAndOnlyIts() {
    let ids = ["app.majr.songstory_699", "app.majr.btsalbum_1299"]

    let matches699 = ids.filter {
      Store.usdCents(inProductID: $0) == Store.usdCents(forPrice: Decimal(string: "6.99")!)
    }
    XCTAssertEqual(matches699, ["app.majr.songstory_699"])

    let matches1299 = ids.filter {
      Store.usdCents(inProductID: $0) == Store.usdCents(forPrice: Decimal(string: "12.99")!)
    }
    XCTAssertEqual(matches1299, ["app.majr.btsalbum_1299"])

    // A price with no product must match nothing — the old Product.price
    // comparison could silently collide; the cents match cannot.
    let matchesNone = ids.filter {
      Store.usdCents(inProductID: $0) == Store.usdCents(forPrice: Decimal(string: "2.99")!)
    }
    XCTAssertEqual(matchesNone, [])
  }
}
