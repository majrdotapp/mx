import IdentityAuth
import XCTest

/// How a refresh failure is allowed to surface.
///
/// `performRefresh` speaks two distinct failure languages, and callers act on
/// the difference: a THROWN error is transient (the identity host never judged
/// the refresh token) and must leave the session intact, while a returned
/// `false` is definitive and lets the request middleware escalate to signout.
/// Collapsing the two is the bug that signed out every user with an expired
/// token whenever the identity host blipped.
///
/// The client builds its URLSession internally, so only the paths that fail
/// before or without a valid HTTP response are reachable from a test: the
/// keychain-rotation retry and the post-signout cancellation guard need a
/// server that answers, and are covered by review instead.
final class AuthClientRefreshTests: XCTestCase {
  /// In-memory stand-in for the keychain, so tests can seed a session and
  /// observe whether a failure path cleared it.
  private final class StorageStub: Storage {
    var stored: Session?

    init(stored: Session? = nil) {
      self.stored = stored
    }

    func get() -> Session? { stored }
    func set(value: Session) { stored = value }
    func remove() { stored = nil }
  }

  /// `Session`'s memberwise init is internal; decode one through its public
  /// Codable conformance instead.
  private func makeSession(refreshToken: String = "refresh-token") throws -> Session {
    let json = """
    {"accessToken": "access-token", "refreshToken": "\(refreshToken)", "userID": "user-1"}
    """
    return try JSONDecoder().decode(Session.self, from: Data(json.utf8))
  }

  func testUnreachableIdentityHostThrowsAndPreservesTheSession() async throws {
    let storage = StorageStub(stored: try makeSession())

    // Port 9 (discard) is closed on localhost: the connection is refused
    // before any HTTP response exists, which is exactly the transient shape.
    let client = AuthClient(
      apiBasePath: "",
      identityURL: "http://127.0.0.1:9",
      publishableKey: "",
      storage: storage,
      timeoutIntervalForRequests: 2
    )

    do {
      _ = try await client.refresh()
      XCTFail("A refresh that never reached the server must throw, not report a verdict")
    } catch {
      // Expected: the transient failure propagates as a throw.
    }

    XCTAssertNotNil(
      storage.stored,
      "A transient failure must not clear the stored session — only a server rejection may"
    )
    if case .authenticated = client.state {
      // Still signed in; the middleware decides what to do with the throw.
    } else {
      XCTFail("State must remain authenticated through a transient refresh failure")
    }
  }

  func testRefreshWithoutASessionReportsFalseRatherThanThrowing() async throws {
    let client = AuthClient(
      apiBasePath: "",
      identityURL: "http://127.0.0.1:9",
      publishableKey: "",
      storage: StorageStub(),
      timeoutIntervalForRequests: 2
    )

    // No session means no refresh token to send: there is nothing transient
    // about it, so it must be the definitive `false`, not a thrown error.
    let refreshed = try await client.refresh()
    XCTAssertFalse(refreshed)
  }

  func testMissingIdentityURLReportsFalseRatherThanThrowing() async throws {
    let client = AuthClient(
      apiBasePath: "",
      identityURL: "",
      publishableKey: "",
      storage: StorageStub(stored: try makeSession()),
      timeoutIntervalForRequests: 2
    )

    // A build with nowhere to send the refresh cannot succeed later either;
    // throwing would make middleware treat a configuration defect as a blip.
    let refreshed = try await client.refresh()
    XCTAssertFalse(refreshed)
  }
}
