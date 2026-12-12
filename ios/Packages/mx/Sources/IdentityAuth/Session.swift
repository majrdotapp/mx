import Foundation

public struct Session: Codable, Equatable {
  public var accessToken: String
  public var refreshToken: String
  public var userID: String
}
