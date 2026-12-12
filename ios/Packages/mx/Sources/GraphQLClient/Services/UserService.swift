import Foundation
import Models
import Sentry
import SwiftGraphQLClient

public class UserService: GraphQLService, UserRepository, ObservableObject {
  public func me() async -> Models.User? {
    let query = Models.User.me()

    // networkOnly: this is the caller's identity. Serving it from the
    // document cache risks answering with a previous account's user after
    // an account switch.
    guard let response = try? await graphQLClient.query(query, as: "GetCurrentUser", policy: .networkOnly) else {
      return nil
    }

    SentrySDK.setUser(Sentry.User(userId: response.data.id.uuidString))

    return response.data
  }

  /// nil when the terms fail to load. Callers then leave the earnings out
  /// rather than guess them, as the web dashboard does.
  public func sellingTerms() async -> SellingTerms? {
    try? await graphQLClient.query(SellingTerms.query, as: "SellingTerms").data
  }
}
