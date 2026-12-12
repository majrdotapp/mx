import Analytics
import Configuration
import GraphQLClient
import Models
import PassKit
import StripeApplePay
import SwiftUI
import UIKit

public typealias PaymentCompletionHandler = (Bool) -> Void

/// Apple Pay for tracks and posts. The sheet is owned by `STPApplePayContext`,
/// which confirms the payment against a server-priced Stripe PaymentIntent — so
/// unlike the PassKit path this replaced, it actually charges the card.
///
/// The client is never proof of purchase. A successful sheet only means Stripe
/// charged; the entitlement is granted by `completeStripeTransaction`, which the
/// server refuses unless it can retrieve a succeeded intent bound to this exact
/// transaction. Every other path reports `false`.
///
/// Nothing here is durable, deliberately. A charge that never reaches
/// `completeStripeTransaction` is recovered server-side from Stripe's
/// payment_intent.succeeded webhook, so entitlement never depends on this process
/// surviving or remembering anything.
@MainActor
public class PaymentHandler: NSObject, ObservableObject {
  // The song that contains the item — analytics attributes both rails' events
  // to a song and its artist.
  public let song: Song
  public var item: PremiumContent!
  public var completionHandler: PaymentCompletionHandler!

  // One payment attempt's state: set as the attempt progresses, cleared when it
  // ends. A handler outlives its attempt (it's a @StateObject on the list row),
  // so anything left here would leak into the next tap.
  private var transactionID: UUID?
  private var paymentIntentID: String?

  // The server's price for this attempt, from the transaction it created —
  // analytics reports the amount the sheet showed, not the price the row was
  // loaded with.
  private var transactionAmount: Decimal?

  // An attempt owns this handler until it reports a result. Completion runs after
  // the sheet dismisses and the UI is live again, so without this a second tap
  // would overwrite the first attempt's ids and callback mid-flight — and the
  // first attempt's `finish` would then answer the second attempt's caller.
  private var isPaying = false

  public init(song: Song, item: PremiumContent) {
    self.song = song
    self.item = item
  }

  public static let supportedNetworks: [PKPaymentNetwork] = [
    .amex,
    .discover,
    .masterCard,
    .visa
  ]

  public class func applePayStatus() -> (canMakePayments: Bool, canSetupCards: Bool) {
    return (PKPaymentAuthorizationController.canMakePayments(),
            PKPaymentAuthorizationController.canMakePayments(usingNetworks: supportedNetworks))
  }

  /// Same keys as the StoreKit rail's events (Store.purchaseProperties), so
  /// one funnel covers both, plus which post or track was bought.
  private func analyticsProperties(amount: Decimal?) -> [String: Any] {
    var properties: [String: Any] = [
      "song_id": song.id.uuidString,
      "song_title": song.title,
      "artist_id": song.artistID.uuidString,
      "rail": "apple_pay",
    ]
    switch item {
    case let .post(post)?:
      properties["item"] = "post"
      properties["item_id"] = post.id.uuidString
    case let .track(track)?:
      properties["item"] = "track"
      properties["item_id"] = track.id.uuidString
    case nil:
      break
    }
    if let amount {
      properties["price"] = NSDecimalNumber(decimal: amount).doubleValue
    }
    return properties
  }

  public func startPayment(_ item: PremiumContent, endMerchantName: String?, completion: @escaping PaymentCompletionHandler) {
    guard !isPaying else {
      debugPrint("Apple Pay: an attempt is already in flight")
      return
    }

    isPaying = true
    resetAttempt()
    completionHandler = completion
    self.item = item

    Analytics.capture(.purchaseStarted, analyticsProperties(amount: nil))

    Task {
      // Create the transaction BEFORE the sheet so the amount on it is the
      // server's, not the price this row happened to be loaded with. The server
      // re-prices a reused pending transaction, so if the artist changed the
      // price since load, this is where we find out — rather than showing one
      // number and charging another.
      let transaction: Models.Transaction? = switch item {
      case .post(let post):
        await TransactionService.shared.createAppTransaction(post: post)
      case .track(let track):
        await TransactionService.shared.createAppTransaction(track: track)
      }

      guard let transaction else {
        finish(granted: false)
        return
      }

      transactionID = transaction.id
      transactionAmount = transaction.amount

      // Sets merchantCapabilities, country and currency the way Stripe expects.
      let paymentRequest = StripeAPI.paymentRequest(
        withMerchantIdentifier: "merchant.app.majr.mx",
        country: "US",
        currency: "USD"
      )
      paymentRequest.supportedNetworks = PaymentHandler.supportedNetworks
      // The sheet shows the amount Stripe will actually charge, in every
      // environment. A build is non-charging because its Stripe key is a test
      // key — the client does not fake the amount.
      paymentRequest.paymentSummaryItems = [
        PKPaymentSummaryItem(
          label: endMerchantName != nil ? "\(endMerchantName!) (via \(ProductInfo.displayName))" : ProductInfo.displayName,
          amount: NSDecimalNumber(decimal: transaction.amount),
          type: .final
        )
      ]

      // Stripe wants a fresh context per presentation, and retains it itself for
      // as long as the sheet is up — so there's nothing for us to hold on to.
      guard let context = STPApplePayContext(paymentRequest: paymentRequest, delegate: self) else {
        debugPrint("Failed to present Apple Pay")
        finish(granted: false)
        return
      }

      context.presentApplePay()
    }
  }

  // Clears the previous attempt so a second tap can never reuse the first one's
  // transaction or intent.
  private func resetAttempt() {
    transactionID = nil
    paymentIntentID = nil
    transactionAmount = nil
  }

  // Reports the outcome exactly once, then releases the handler for the next tap.
  private func finish(granted: Bool) {
    let handler = completionHandler
    resetAttempt()
    completionHandler = nil
    isPaying = false
    handler?(granted)
  }
}

extension PaymentHandler: ApplePayContextDelegate {
  // The user authorized Apple Pay. Ask the server to price a PaymentIntent for
  // the transaction we already created, and hand Stripe the secret to confirm
  // with. Throwing here fails the sheet without charging.
  public func applePayContext(
    _ context: STPApplePayContext,
    didCreatePaymentMethod paymentMethod: StripeAPI.PaymentMethod,
    paymentInformation: PKPayment
  ) async throws -> String {
    guard let transactionID else { throw StoreError.transactionCreationFailed }

    guard let intent = await TransactionService.shared
      .createTransactionPaymentIntent(transactionID: transactionID)
    else {
      throw StoreError.transactionCreationFailed
    }

    paymentIntentID = intent.id
    return intent.clientSecret
  }

  public func applePayContext(
    _ context: STPApplePayContext,
    didCompleteWith status: STPApplePayContext.PaymentStatus,
    error: Error?
  ) {
    guard case .success = status, let transactionID, let paymentIntentID else {
      // Cancelled, failed, or we never got far enough to have a payment to
      // verify. Nothing was charged, so grant nothing.
      if case .userCancellation = status, let transactionAmount {
        // Same shape as the StoreKit rail's event, so one insight covers both.
        Analytics.capture(.purchaseCancelled, analyticsProperties(amount: transactionAmount))
      }
      finish(granted: false)
      return
    }

    // The card is charged as of now — that is the purchase, whatever happens
    // to the entitlement grant below (the webhook recovers a failed grant).
    if let transactionAmount {
      Analytics.capture(.purchaseCompleted, analyticsProperties(amount: transactionAmount))
    }

    // Completing here is the fast path — it gets
    // the buyer their entitlement immediately. It is NOT the durable one: if this
    // fails, the app dies, or the network is gone, the server reconciles from
    // Stripe's payment_intent.succeeded webhook. Stripe owns payment state; this
    // client owns the purchase UX and nothing more.
    Task {
      let granted = await TransactionService.shared.completeStripeTransaction(
        appTransactionID: transactionID,
        stripePaymentIntentID: paymentIntentID
      ) != nil

      finish(granted: granted)
    }
  }
}
