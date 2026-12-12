import Foundation
import Models
import StoreKit

/// Two payment rails, represented directly: songs charge through StoreKit, and
/// tracks/posts charge through Stripe with Apple Pay. Each has its own proof of
/// purchase, and the server is the entitlement boundary for both.
public protocol TransactionRepository {
  func createAppTransaction(song: Song) async -> Models.Transaction?

  func createAppTransaction(track: Track) async -> Models.Transaction?

  func createAppTransaction(post: Post) async -> Models.Transaction?

  // Songs. `jws` comes from the StoreKit VerificationResult.
  func completeStoreKitTransaction(
    appTransactionID id: UUID,
    transaction: StoreKit.Transaction,
    jws: String
  ) async -> Models.Transaction?

  // Tracks and posts.
  func createTransactionPaymentIntent(transactionID id: UUID) async -> StripePaymentIntent?

  func completeStripeTransaction(
    appTransactionID id: UUID,
    stripePaymentIntentID: String
  ) async -> Models.Transaction?
}
