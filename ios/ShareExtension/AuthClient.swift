import Configuration
import Foundation
import IdentityAuth

enum AuthClient {
  static let shared = IdentityAuth.AuthClient(
    apiBasePath: Configuration.apiBaseURL,
    identityURL: Configuration.identityURL,
    publishableKey: Configuration.identityPublishableKey,
    timeoutIntervalForRequests: Configuration.timeoutIntervalForRequests
  )
}
