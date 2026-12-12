export const schema = gql`
  enum ClientVersionStatus {
    ALLOWED
    UPGRADE_REQUIRED
    MALFORMED
  }

  enum ClientVersionUpgradeCause {
    BLOCKED_VERSION
    BLOCKED_RANGE
    BELOW_MINIMUM
  }

  """
  Default-allow client version policy: a version is allowed unless an active
  rule blocks it. MALFORMED is a distinct verdict so bad version strings are
  never silently blocked.
  """
  type ClientVersionPolicyResult {
    status: ClientVersionStatus!
    "Set when status is UPGRADE_REQUIRED."
    cause: ClientVersionUpgradeCause
    "Lowest allowed version; set when cause is BELOW_MINIMUM."
    minimumVersion: String
  }

  type Query {
    clientVersionPolicy(
      platform: String!
      version: String!
    ): ClientVersionPolicyResult! @skipAuth
  }
`
