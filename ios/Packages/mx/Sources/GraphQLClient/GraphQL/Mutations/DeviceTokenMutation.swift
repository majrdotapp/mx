import Combine
import Foundation
import Models
import SwiftGraphQL

public extension DeviceToken {
  static func sync(token: String) -> Selection<DeviceToken, Objects.Mutation> {
    Selection<DeviceToken, Objects.Mutation> {
      try $0.updateDeviceToken(
        token: token,
        selection: DeviceToken.selection
      )
    }
  }
}
