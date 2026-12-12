import Foundation
import SwiftGraphQL

/// Default-allow client version policy: the backend explicitly
/// blocks known-bad versions or enforces a platform minimum during protocol
/// migrations; everything else — including versions newer than the backend
/// knows about — is allowed. Replaces the retired `supportedClients`
/// allow-list, which rejected any version it had never been told about.
public enum ClientVersionPolicyQuery {
  public static func query(version: String) -> Selection<Enums.ClientVersionStatus, Objects.Query> {
    Selection<Enums.ClientVersionStatus, Objects.Query> {
      try $0.clientVersionPolicy(
        platform: "ios",
        version: version,
        selection: Selection<Enums.ClientVersionStatus, Objects.ClientVersionPolicyResult> {
          try $0.status()
        }
      )
    }
  }
}
