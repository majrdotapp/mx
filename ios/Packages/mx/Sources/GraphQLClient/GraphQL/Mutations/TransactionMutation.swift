import Combine
import Foundation
import Models
import StoreKit
import SwiftGraphQL

public extension Models.Transaction {
  static func createTransaction(
    songID: UUID? = nil,
    trackID: UUID? = nil,
    postID: UUID? = nil
  ) -> Selection<Models.Transaction, Objects.Mutation> {
    Selection<Models.Transaction, Objects.Mutation> { (mutation: Fields<Objects.Mutation>) in
      try mutation.createTransaction(
        input: InputObjects.CreateTransactionInput(
          postId: OptionalArgument<UUID>(absent: postID),
          songId: OptionalArgument<UUID>(absent: songID),
          trackId: OptionalArgument<UUID>(absent: trackID)
        ),
        selection: Transaction.selection
      )
    }
  }

  // Songs, via StoreKit. `jws` is the signed payload the server verifies with
  // Apple — it lives on the VerificationResult, not on the Transaction, so the
  // caller passes it in. The `appStoreTransaction` blob rides along for audit.
  static func completeStoreKitTransaction(
    id: UUID,
    appStoreTransaction: StoreKit.Transaction,
    jws: String
  ) -> Selection<Models.Transaction, Objects.Mutation> {
    Selection<Models.Transaction, Objects.Mutation> { (mutation: Fields<Objects.Mutation>) in
      try mutation.completeTransaction(
        id: id,
        input: InputObjects.CompleteTransactionInput(
          appStoreTransaction: OptionalArgument<String>(
            absent: String(data: appStoreTransaction.jsonRepresentation, encoding: .utf8)
          ),
          jws: OptionalArgument<String>(absent: jws)
        ),
        selection: Transaction.selection
      )
    }
  }

  // Tracks and posts, via Apple Pay. Their prices are artist-set, so they can't
  // go through StoreKit's fixed tiers — the server prices a Stripe PaymentIntent
  // and returns the id along with the secret.
  static func createTransactionPaymentIntent(
    transactionID: UUID
  ) -> Selection<StripePaymentIntent, Objects.Mutation> {
    Selection<StripePaymentIntent, Objects.Mutation> { (mutation: Fields<Objects.Mutation>) in
      try mutation.createTransactionPaymentIntent(
        transactionId: transactionID,
        selection: Selection<StripePaymentIntent, Objects.StripePaymentIntent> {
          StripePaymentIntent(id: try $0.id(), clientSecret: try $0.clientSecret())
        }
      )
    }
  }

  // Tracks and posts, once Stripe has charged. The server retrieves the intent
  // and requires it to have succeeded for this transaction before it grants.
  static func completeStripeTransaction(
    id: UUID,
    stripePaymentIntentID: String
  ) -> Selection<Models.Transaction, Objects.Mutation> {
    Selection<Models.Transaction, Objects.Mutation> { (mutation: Fields<Objects.Mutation>) in
      try mutation.completeTransaction(
        id: id,
        input: InputObjects.CompleteTransactionInput(
          stripePaymentIntentId: OptionalArgument<String>(absent: stripePaymentIntentID)
        ),
        selection: Transaction.selection
      )
    }
  }
}
