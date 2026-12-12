import Foundation

public struct AccountDeletionRequest: Identifiable, Equatable {
  public var id: UUID
  public var createdAt: Date
  public var updatedAt: Date?
  public var userID: String

  public init(id: UUID, createdAt: Date, updatedAt: Date? = nil, userID: String) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.userID = userID
  }
}
