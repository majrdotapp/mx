import Foundation

public struct DeviceToken: Codable, Equatable {
  public var userId: String
  public var token: String

  public init(userId: String, token: String) {
    self.userId = userId
    self.token = token
  }
}
