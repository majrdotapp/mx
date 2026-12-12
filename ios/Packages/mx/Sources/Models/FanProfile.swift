import Foundation

public struct FanProfile: Identifiable, Equatable {
  public var id: UUID
  public var userId: String
  public var birthday: Date?
  public var email: String?
  public var phone: String?
  public var location: String?

  public init(
    id: UUID,
    userId: String,
    birthday: Date? = nil,
    email: String? = nil,
    phone: String? = nil,
    location: String? = nil)
  {
    self.id = id
    self.userId = userId
    self.birthday = birthday
    self.email = email
    self.phone = phone
    self.location = location
  }
}
