import Foundation
import Models
import SwiftGraphQL

public extension Transaction {
  static var selection: Selection<Transaction, Objects.Transaction> =
    Selection<Transaction, Objects.Transaction> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    let userID = try $0.userId()

    let songID = try $0.songId()
    let trackID = try $0.trackId()
    let postID = try $0.postId()

    let amount = try $0.amount()

    let rawStatus = try $0.status()
    let status = Transaction.TransactionStatus(rawValue: rawStatus.rawValue) ?? Transaction.TransactionStatus.pending

    return Transaction(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      userID: userID,
      songID: songID,
      trackID: trackID,
      postID: postID,
      amount: amount,
      status: status
    )
  }

  static func query(id: UUID) -> Selection<Transaction?, Objects.Query> {
    Selection<Transaction?, Objects.Query> {
      try $0.transaction(id: id, selection: Transaction.selection.nullable)
    }
  }
}
