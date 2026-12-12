import Foundation
import Models
import Sentry
import StoreKit

public class TransactionService: GraphQLService, TransactionRepository, ObservableObject {
  public static let shared: TransactionService = .init(graphQLClient: GraphQLClient.shared)

  /// Records what is at stake before a money mutation runs.
  ///
  /// These paths used to call `SentrySDK.capture(error:)` in their catch
  /// blocks, but the async wrappers in `SwiftGraphQL+AsyncAwait.swift`
  /// already capture the final failure of every GraphQL call — so a failed
  /// purchase produced two events, which is the multiplication this batch
  /// set out to remove. A breadcrumb laid down BEFORE the call rides along
  /// on that single event instead, and says the thing the generic GraphQL
  /// error cannot: whether the customer's card has already been charged.
  private func noteMoneyPath(_ message: String, transactionID: UUID, charged: Bool) {
    let crumb = Breadcrumb()
    crumb.level = .info
    crumb.category = "Purchase"
    crumb.message = message
    crumb.data = [
      "transactionID": transactionID.uuidString,
      "alreadyCharged": charged.description,
    ]
    SentrySDK.addBreadcrumb(crumb)
  }

  public func createAppTransaction(song: Song) async -> Models.Transaction? {
    print("Store: creating App Transaction...")
    let mutation = Models.Transaction.createTransaction(songID: song.id)
    guard let result = try? await GraphQLClient.shared.mutate(mutation, as: "CreateTransaction") else {
      return nil
    }

    return result.data
  }

  public func createAppTransaction(track: Track) async -> Models.Transaction? {
    print("Store: creating App Transaction...")
    let mutation = Models.Transaction.createTransaction(trackID: track.id)
    guard let result = try? await GraphQLClient.shared.mutate(mutation, as: "CreateTransaction") else {
      return nil
    }

    return result.data
  }

  public func createAppTransaction(post: Post) async -> Models.Transaction? {
    print("Store: creating App Transaction...")
    let mutation = Models.Transaction.createTransaction(postID: post.id)
    guard let result = try? await GraphQLClient.shared.mutate(mutation, as: "CreateTransaction") else {
      return nil
    }

    return result.data
  }

  // Completion targets an existing transaction UUID and is designed to be
  // repeated on StoreKit redelivery, so it is idempotent and safe to retry.
  // The user has already been charged at this point; retrying in place beats
  // waiting for a redelivery after relaunch.
  public func completeStoreKitTransaction(
    appTransactionID id: UUID,
    transaction: StoreKit.Transaction,
    jws: String
  ) async -> Models.Transaction? {
    print("Store: completing App Transaction...")
    let mutation = Models.Transaction.completeStoreKitTransaction(
      id: id,
      appStoreTransaction: transaction,
      jws: jws
    )

    noteMoneyPath("Completing a StoreKit purchase", transactionID: id, charged: true)

    do {
      let result = try await graphQLClient.mutate(mutation, as: "CompleteTransaction", retrying: true)
      return result.data
    } catch {
      // The user has been charged and the completion just failed even after
      // retries. The wrapper has already sent this to Sentry, carrying the
      // crumb above — capturing again here only doubled the event count.
      print(error)
    }

    return nil
  }

  // NOT retried: each call creates a PaymentIntent. The server keys creation on
  // the transaction id so a repeat returns the same intent rather than a second
  // one, but there's nothing to gain from retrying here — the user hasn't been
  // charged yet, so failing out and letting them tap again is the honest answer.
  public func createTransactionPaymentIntent(transactionID id: UUID) async -> StripePaymentIntent? {
    print("Store: creating Stripe PaymentIntent...")
    let mutation = Models.Transaction.createTransactionPaymentIntent(transactionID: id)

    noteMoneyPath("Creating a Stripe PaymentIntent", transactionID: id, charged: false)

    do {
      let result = try await graphQLClient.mutate(mutation, as: "CreateTransactionPaymentIntent")
      return result.data
    } catch {
      // Fails a purchase attempt before any charge. Still a money path — the
      // crumb above says so on the event the wrapper already captured.
      print(error)
    }

    return nil
  }

  // Same idempotency guarantees as the StoreKit rail: the server short-circuits
  // an already-SUCCESS transaction and claims the PENDING -> SUCCESS flip with a
  // single conditional write, so a replay can't grant or bill twice. The user has
  // already been charged by the time we get here, so retry rather than drop it.
  public func completeStripeTransaction(
    appTransactionID id: UUID,
    stripePaymentIntentID: String
  ) async -> Models.Transaction? {
    print("Store: completing App Transaction...")
    let mutation = Models.Transaction.completeStripeTransaction(
      id: id,
      stripePaymentIntentID: stripePaymentIntentID
    )

    noteMoneyPath("Completing a Stripe purchase", transactionID: id, charged: true)

    do {
      let result = try await graphQLClient.mutate(mutation, as: "CompleteTransaction", retrying: true)
      return result.data
    } catch {
      // The card is charged; only the webhook can still grant the content.
      // The wrapper's single event carries the crumb above.
      print(error)
    }

    return nil
  }
}
