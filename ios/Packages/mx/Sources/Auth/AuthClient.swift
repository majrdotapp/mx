import Configuration
import Foundation
import IdentityAuth

public enum AuthClient {
  public static let shared = IdentityAuth.AuthClient(
    apiBasePath: Configuration.apiBaseURL,
    identityURL: Configuration.identityURL,
    publishableKey: Configuration.identityPublishableKey,
    timeoutIntervalForRequests: Configuration.timeoutIntervalForRequests
  )
}
