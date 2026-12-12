import Analytics
import Foundation
// import AppCore
import GraphQLClient
import Models
import Sentry
import StoreKit

public enum StoreError: Error {
  case failedVerification
  case productNotAvailable
  case transactionCreationFailed
}

public class Store: ObservableObject {
  public static let shared: Store = .init()
  
  public var transactionService: TransactionRepository = TransactionService.shared
  
  @Published public private(set) var products: [Product]
  
  public var updateListenerTask: Task<Void, Error>? = nil
  public var debug = false
  
  public init() {
    // Initialize empty products, and then do a product request asynchronously to fill them in.
    products = []
    
    // Start a transaction listener as close to app launch as possible so you don't miss any transactions.
    updateListenerTask = listenForTransactions()
    
    Task {
      // During store initialization, request products from the App Store.
      await requestProducts()
    }

    // NB: there is no Stripe equivalent of the listener above, on purpose. Apple
    // redelivers StoreKit transactions to the client, so the client retries;
    // Stripe redelivers to the SERVER, so the server reconciles from
    // payment_intent.succeeded. Recovery is not the client's job on that rail.
  }
  
  @MainActor
  public func requestProducts() async {
    do {
      let productIDs = [
        "app.majr.songstory_699",
        "app.majr.btsalbum_1299"
      ]
      
      let storeProducts = try await Product.products(for: productIDs)

      for product in storeProducts where product.type != .consumable {
        // Ignore this product.
        print("Store: Unknown product \(product.id)")
      }

      // Assign, don't append: purchase() retries this after a failed
      // launch-time request, and a retry must not duplicate entries.
      products = storeProducts.filter { $0.type == .consumable }
    } catch {
      print("Store: Failed product request from the App Store server: \(error.localizedDescription)")
    }
  }
  
  public func listenForTransactions() -> Task<Void, Error> {
    return Task.detached {
      // Iterate through any transactions that don't come from a direct call to `purchase()`.
      for await result in StoreKit.Transaction.updates {
        do {
          let transaction = try self.checkVerified(result)
          
          guard let appTransactionID = transaction.appAccountToken else {
            // Every purchase this app starts carries the token, so this is a
            // transaction from outside our flow (e.g. a promoted purchase
            // from the App Store product page). Without the token there is no
            // server transaction to complete and no way to learn which song
            // was bought — leaving it unfinished would just make StoreKit
            // redeliver it on every launch forever. Finish it and page
            // Sentry so the charge can be reconciled (or refunded) by hand.
            SentrySDK.capture(message: "StoreKit transaction without appAccountToken; finished unfulfilled. product=\(transaction.productID) transaction=\(transaction.id)")
            await transaction.finish()
            continue
          }

          guard let appTransaction = await self.transactionService.completeStoreKitTransaction(
            appTransactionID: appTransactionID,
            transaction: transaction,
            jws: result.jwsRepresentation
          ) else {
            // Leave the transaction unfinished so StoreKit redelivers it and we retry the backend.
            continue
          }
        
          NotificationCenter.default.post(
            name: NSNotification.Name("app.majr.purchase.success"),
            object: nil,
            userInfo: [
              "songID": appTransaction.songID
            ]
          )
          
          // Always finish a transaction.
          await transaction.finish()

          // A redelivered transaction (Ask to Buy approval, retry after a
          // relaunch) arrives with only the server transaction — no Song, so
          // no song_title/artist_id. Those ride only on the purchase() path.
          Analytics.capture(
            .purchaseCompleted,
            [
              "song_id": appTransaction.songID?.uuidString ?? "",
              "price": NSDecimalNumber(decimal: appTransaction.amount).doubleValue,
              "rail": "storekit",
              "item": "project",
              "redelivered": true,
            ]
          )
        } catch {
          // StoreKit has a transaction that fails verification. Don't deliver content to the user.
          print("Transaction failed verification")
        }
      }
    }
  }
  
  /// The USD cents a product id encodes, e.g. 699 for `app.majr.songstory_699`.
  /// Every product id must follow this convention — it is what ties a song's
  /// server-side USD price to a StoreKit product.
  static func usdCents(inProductID id: String) -> Int? {
    id.split(separator: "_").last.flatMap { Int($0) }
  }

  /// A server-side USD price as whole cents, the unit product ids encode.
  static func usdCents(forPrice price: Decimal) -> Int {
    NSDecimalNumber(decimal: price * 100).intValue
  }

  /// The server prices songs in USD; product ids encode that USD price in
  /// cents. Match on the id, never on `Product.price`: StoreKit localizes
  /// price to the device's storefront, so comparing it against the server's
  /// USD number only ever matches in the US store.
  public func getProduct(forUSDPrice price: Decimal) -> Product? {
    let cents = Self.usdCents(forPrice: price)
    return products.first(where: { Self.usdCents(inProductID: $0.id) == cents })
  }

  /// One shape for every project purchase event, so a funnel can join them
  /// to the feed on song_id. `price` is a Double: PostHog serializes
  /// properties as JSON, and a sum or average needs a number (Mixpanel got a
  /// string, which no chart could add up).
  static func purchaseProperties(_ song: Song, price: Decimal? = nil) -> [String: Any] {
    var properties: [String: Any] = [
      "song_id": song.id.uuidString,
      "song_title": song.title,
      "artist_id": song.artistID.uuidString,
      "rail": "storekit",
      "item": "project",
    ]
    if let price = price ?? song.price {
      properties["price"] = NSDecimalNumber(decimal: price).doubleValue
    }
    return properties
  }

  /// The song's price as the App Store shows it in the fan's storefront,
  /// e.g. "$6.99" or "6,99 €". Nil until products load, or for a song with
  /// no price or no matching product; callers then show a plain "Buy".
  public func displayPrice(for song: Song) -> String? {
    song.price.flatMap { getProduct(forUSDPrice: $0)?.displayPrice }
  }

  public func purchase(_ song: Song) async throws -> Product.PurchaseResult? {
    // The funnel's third step, after feed_post_impression and feed_open_song.
    // song_id joins it to the feed events; the sheet itself comes later.
    Analytics.capture(.purchaseStarted, Self.purchaseProperties(song))

    guard let appTransaction = await transactionService.createAppTransaction(song: song) else {
      throw StoreError.transactionCreationFailed
    }

    // The launch-time product request can fail (e.g. an offline launch) and
    // nothing else retries it; without this, every purchase for the rest of
    // the session throws with an empty catalog.
    if products.isEmpty {
      await requestProducts()
    }

    guard let price = song.price,
          let product = getProduct(forUSDPrice: price)
    else {
      SentrySDK.capture(message: "No StoreKit product for song price. song=\(song.id) price=\(song.price.map(String.init(describing:)) ?? "nil") products=\(products.map(\.id))")
      throw StoreError.productNotAvailable
    }
    
    let result = try await product.purchase(options: [
      .appAccountToken(appTransaction.id)
    ])
    
    if case .success(let verification) = result {
      let transaction = try checkVerified(verification)

      guard let appTransactionID = transaction.appAccountToken else {
        print("Error: No appTransactionID on the StoreKit.Transaction. This should not happen!")
        return nil
      }
      
      guard let _ = await transactionService.completeStoreKitTransaction(
        appTransactionID: appTransactionID,
        transaction: transaction,
        jws: verification.jwsRepresentation
      ) else {
        // The user was charged but the backend call failed. Leave the transaction
        // unfinished so the Transaction.updates listener retries and grants the content.
        return nil
      }

      await transaction.finish()

      Analytics.capture(.purchaseCompleted, Self.purchaseProperties(song, price: price))
    }

    if case .userCancelled = result {
      Analytics.capture(.purchaseCancelled, Self.purchaseProperties(song, price: price))
      
      return nil
    }
    
    return result
  }
  
  public func checkVerified<T>(_ result: VerificationResult<T>) throws -> T {
    print("Store: verifying transaction...")
    // Check whether the JWS passes StoreKit verification.
    switch result {
    case .unverified:
      // StoreKit parses the JWS, but it fails verification.
      throw StoreError.failedVerification
    case .verified(let safe):
      // The result is verified. Return the unwrapped value.
      return safe
    }
  }
}
