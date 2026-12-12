// TOMBSTONE. The supported_client table, its service and its seed
// are gone; only this field survives, and only for already-shipped clients.
//
// Pre-identity iOS builds (<= 4.2.1) call this BEFORE authenticating, as their
// version check. That check fails OPEN on a query error — see the shipped
// source, iOS/Views/VersionCheck.swift:
//
//     guard let supported = await fetchSupportedVersions() else { return }
//
// So deleting the field outright would not force those builds to upgrade; it
// would silently skip their version check and drop them onto a login screen
// whose SuperTokens endpoints no longer exist — no prompt, no explanation, and
// no way back except guessing to update from the App Store.
//
// Answering with an empty list instead keeps `!supported.contains(version)`
// true, which is exactly the update-required screen those builds already ship,
// complete with its App Store button. One tap instead of a dead end.
//
// Delete this file once pre-identity builds are extinct in the wild (watch
// call volume). New clients never touch it — they use clientVersionPolicy.
export const schema = gql`
  type SupportedClient {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime
    endpoint: String!
    version: String!
  }

  type Query {
    supportedClients(endpoint: String): [SupportedClient!]! @skipAuth
  }
`
