import Combine
import Foundation
import Models
import SwiftGraphQL

public extension AccountDeletionRequest {
  static func create() -> Selection<UUID, Objects.Mutation> {
    Selection<UUID, Objects.Mutation> {
      try $0.createAccountDeletionRequest(
        selection: Selection<UUID, Objects.AccountDeletionRequest> {
          try $0.id()
        }
      )
    }
  }
}
