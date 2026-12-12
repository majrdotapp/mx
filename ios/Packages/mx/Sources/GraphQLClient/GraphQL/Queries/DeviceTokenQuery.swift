import Foundation
import Models
import SwiftGraphQL

public extension DeviceToken {
  static var selection: Selection<DeviceToken, Objects.DeviceToken> =
    Selection<DeviceToken, Objects.DeviceToken> {
    let userId = try $0.userId()
    let token = try $0.token()

    return DeviceToken(userId: userId, token: token)
  }
}
