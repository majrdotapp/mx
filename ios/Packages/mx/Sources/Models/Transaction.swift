import Foundation

public struct Transaction: Codable, Equatable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date?
  public let userID: UUID

  public let songID: UUID?
  public let trackID: UUID?
  public let postID: UUID?

  public let amount: Decimal
  public let status: TransactionStatus

  public init(id: UUID, createdAt: Date, updatedAt: Date?, userID: UUID, songID: UUID?, trackID: UUID?, postID: UUID?, amount: Decimal, status: TransactionStatus) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.userID = userID
    self.songID = songID
    self.trackID = trackID
    self.postID = postID
    self.amount = amount
    self.status = status
  }
}

public extension Transaction {
  enum TransactionStatus: String, Codable {
    case pending = "PENDING"
    case success = "SUCCESS"
    case canceled = "CANCELED"
    case failed = "FAILED"
    case refunded = "REFUNDED"
  }
}

/// What the server returns for an Apple Pay purchase (tracks/posts): the secret
/// the Stripe SDK confirms the payment with, and the intent id to send back on
/// completion. Both come from the server so the client never parses one out of
/// the other.
public struct StripePaymentIntent: Equatable {
  public let id: String
  public let clientSecret: String

  public init(id: String, clientSecret: String) {
    self.id = id
    self.clientSecret = clientSecret
  }
}
