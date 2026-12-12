import IdentityAuth
import XCTest

@testable import AppCore

/// What a misconfigured build does.
///
/// `Configuration` returns "" for a missing Info.plist key, so an absent
/// IDENTITY_URL reaches AuthClient as an empty string. That used to be
/// force-unwrapped into a URL, which trapped — at app launch for users, and
/// here for anything that so much as read `AuthClient.shared.state`.
///
/// Every test in this file would have crashed the whole runner before the fix,
/// taking unrelated suites down with it. That they run at all is the
/// assertion; the XCTAsserts only describe what happens instead.
final class AuthClientConfigurationTests: XCTestCase {
  private func misconfiguredClient() -> AuthClient {
    AuthClient(
      apiBasePath: "",
      identityURL: "",
      publishableKey: "",
      timeoutIntervalForRequests: 5
    )
  }

  func testAnEmptyIdentityURLDoesNotTrapOnConstruction() {
    _ = misconfiguredClient()
  }

  func testSendCodeReportsTheMissingConfigurationRatherThanCrashing() async {
    let client = misconfiguredClient()

    do {
      _ = try await client.sendCode(phoneNumber: "+15555550100")
      XCTFail("A client with nowhere to send the request should not succeed")
    } catch let error as AuthClient.AuthError {
      XCTAssertEqual(
        error,
        .identityURLMissing,
        "The failure should name the configuration defect, not look like a network blip"
      )
    } catch {
      XCTFail("Unexpected error: \(error)")
    }
  }

  func testVerifyReportsTheMissingConfigurationRatherThanCrashing() async {
    let client = misconfiguredClient()

    do {
      _ = try await client.verify(code: "000000", for: .init(phoneNumber: "+15555550100"))
      XCTFail("A client with nowhere to send the request should not succeed")
    } catch let error as AuthClient.AuthError {
      XCTAssertEqual(error, .identityURLMissing)
    } catch {
      XCTFail("Unexpected error: \(error)")
    }
  }

  @MainActor
  func testSignoutIsSurvivableWithoutAnIdentityURL() {
    let client = misconfiguredClient()

    // Revocation is best-effort and cannot reach the server here; the local
    // session must still be cleared rather than the call trapping.
    client.signout()
  }

  /// A garbled value is the same class of defect as an absent one, and must
  /// fail the same way rather than producing a URL that points somewhere odd.
  func testAnUnparseableIdentityURLIsTreatedAsMissing() async {
    let client = AuthClient(
      apiBasePath: "",
      identityURL: "not a url at all",
      publishableKey: "",
      timeoutIntervalForRequests: 5
    )

    do {
      _ = try await client.sendCode(phoneNumber: "+15555550100")
      XCTFail("Expected the request to be refused")
    } catch let error as AuthClient.AuthError {
      XCTAssertEqual(error, .identityURLMissing)
    } catch {
      XCTFail("Unexpected error: \(error)")
    }
  }

  /// Syntactically absolute but unusable. Both of these satisfy "has a scheme
  /// and a host", so an absoluteness check alone lets them through to fail
  /// later as an opaque transport error. GoTrue speaks HTTP.
  func testNonHTTPSchemesAreTreatedAsMissing() async {
    for identityURL in ["mailto://identity.example.com", "file://localhost/tmp", "ftp://identity.example.com"] {
      let client = AuthClient(
        apiBasePath: "",
        identityURL: identityURL,
        publishableKey: "",
        timeoutIntervalForRequests: 5
      )

      XCTAssertFalse(
        client.isConfigured,
        "\(identityURL) cannot reach the identity API and must be rejected up front"
      )

      do {
        _ = try await client.sendCode(phoneNumber: "+15555550100")
        XCTFail("Expected \(identityURL) to be refused")
      } catch let error as AuthClient.AuthError {
        XCTAssertEqual(error, .identityURLMissing)
      } catch {
        XCTFail("Unexpected error for \(identityURL): \(error)")
      }
    }
  }

  func testHTTPSchemesAreAccepted() {
    for identityURL in ["https://identity.example.com", "http://localhost:54321", "HTTPS://Identity.Example.com"] {
      let client = AuthClient(
        apiBasePath: "",
        identityURL: identityURL,
        publishableKey: "",
        timeoutIntervalForRequests: 5
      )

      XCTAssertTrue(
        client.isConfigured,
        "\(identityURL) is a usable identity host and must be accepted"
      )
    }
  }

  func testIsConfiguredIsFalseForAMissingIdentityURL() {
    XCTAssertFalse(misconfiguredClient().isConfigured)
  }

  /// The point of the whole exercise: reading auth state is what
  /// AppDataManager does on every unforced refresh, and it is what used to
  /// trap the runner.
  @MainActor
  func testShouldRefreshCanBeAskedWithoutCrashing() {
    let manager = AppDataManager(
      artistRepository: ArtistRepositoryStub(),
      songRepository: SongRepositoryStub(),
      playerCache: VideoPlayerCache(),
      autoRefresh: false
    )

    XCTAssertFalse(
      manager.shouldRefresh(),
      "With no session there is nothing to refresh — but asking must be safe"
    )
  }
}
