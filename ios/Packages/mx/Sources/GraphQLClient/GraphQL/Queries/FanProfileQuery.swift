import Foundation
import Models
import SwiftGraphQL

public extension FanProfile {
  static var selection: Selection<FanProfile, Objects.FanProfile> =
    Selection<FanProfile, Objects.FanProfile> {
    let id = try $0.id()
    let userId = try $0.userId()
    let birthday = try $0.birthday()
    let email = try $0.email()
    let phone = try $0.phone()
    let location = try $0.location()

    return FanProfile(id: id, userId: userId, birthday: birthday, email: email, phone: phone, location: location)
  }

  static func query(userID: String) -> Selection<FanProfile?, Objects.Query> {
    Selection<FanProfile?, Objects.Query> {
      try $0.fanProfile(userId: userID, selection: FanProfile.selection.nullable)
    }
  }
}
