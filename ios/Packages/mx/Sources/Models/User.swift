import Foundation

public struct User: Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date
  public let roles: UserRole
  public let fanProfile: FanProfile?
  public let memberOf: [Artist]

  public init(id: UUID, createdAt: Date, updatedAt: Date, roles: UserRole, fanProfile: FanProfile?, memberOf: [Artist]) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.roles = roles
    self.fanProfile = fanProfile
    self.memberOf = memberOf
  }
}

public extension User {
  enum UserRole: String, Codable {
    case fan = "FAN"
    case artist = "ARTIST"
    case admin = "ADMIN"
  }
}
