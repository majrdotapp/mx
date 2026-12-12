import Foundation
import KeychainAccess

public class KeychainStorage: Storage {
  let keychain: Keychain
  // Distinct from the retired SuperTokens entry ("session") so this engine can
  // never read legacy tokens as its own.
  let sessionKey = "identity-session"
  private let legacySuperTokensSessionKey = "session"

  public init() {
    // No explicit access group: the keychain uses the first entry of the
    // target's keychain-access-groups entitlement,
    // `$(AppIdentifierPrefix)app.majr.SharedItems`, which the app and the
    // Share Extension both list. So no team ID is written in code.
    self.keychain = Keychain(service: "app.majr.mx")

    // Hard cutover: legacy SuperTokens sessions are disposable by
    // decision. Delete the old entry opportunistically; never read or migrate
    // it.
    try? keychain.remove(legacySuperTokensSessionKey)
  }

  public func get() -> Session? {
    guard let data = try? keychain.getData(sessionKey),
          let session = try? JSONDecoder().decode(Session.self, from: data)
    else {
      return nil
    }

    return session
  }

  public func set(value: Session) {
    guard let data = try? JSONEncoder().encode(value),
          let _ = try? keychain.set(data, key: sessionKey)
    else {
      return
    }
  }

  public func remove() {
    guard let _ = try? keychain.remove(sessionKey) else {
      return
    }
  }
}
