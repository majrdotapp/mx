import Models
import XCTest

@testable import AppCore

/// Refresh: loading the first page of artists, and keeping a loaded list
/// on screen through a failed reload.
///
/// Two habits here are deliberate, not stylistic. Managers are built with
/// `autoRefresh: false`, and every load goes through `refresh(force: true)`.
/// Both avoid the unforced path, which consults `shouldRefresh()` and so
/// builds `AuthClient.shared`. Outside an app bundle
/// `Configuration.identityURL` is empty, `AuthClient` force-unwraps it, and
/// the whole runner traps — taking unrelated tests down with it.
@MainActor
final class AppDataManagerRefreshTests: XCTestCase {
  private func makeManager(
    artists: ArtistRepositoryStub
  ) -> AppDataManager {
    AppDataManager(
      artistRepository: artists,
      songRepository: SongRepositoryStub(),
      playerCache: VideoPlayerCache(),
      autoRefresh: false
    )
  }

  func testRefreshReplacesTheListRatherThanAppending() async {
    let first = Artist.fixture(name: "Distant Cowboy")
    let second = Artist.fixture(name: "ZANDOR")

    let repo = ArtistRepositoryStub(pages: [
      .page([first], hasNextPage: false),
      .page([second], hasNextPage: false),
    ])
    let manager = makeManager(artists: repo)

    await manager.refresh(force: true)
    XCTAssertEqual(manager.artists.map(\.id), [first.id])

    await manager.refresh(force: true)
    XCTAssertEqual(
      manager.artists.map(\.id),
      [second.id],
      "A refresh starts the list over; it must not stack pages"
    )
  }

  /// LoadingView fires refresh() on every foreground, so a refresh that fails
  /// over a loaded feed — a brief signal drop plus an app switch — must keep
  /// the feed. The stale list is strictly better than the Offline screen.
  func testFailedRefreshKeepsLoadedStatus() async {
    let existing = Artist.fixture(name: "Distant Cowboy")
    let repo = ArtistRepositoryStub(pages: [.page([existing], hasNextPage: false)])
    let manager = makeManager(artists: repo)

    await manager.refresh(force: true)

    repo.pages = []
    await manager.refresh(force: true)

    if case .loaded = manager.status {} else {
      XCTFail("A failed refresh must not downgrade a loaded feed to .failed")
    }
    XCTAssertEqual(
      manager.artists.map(\.id),
      [existing.id],
      "The loaded feed must survive the failed refresh"
    )
  }

  func testFailedRefreshWithNothingLoadedMarksStatusFailed() async {
    let repo = ArtistRepositoryStub(pages: [])
    let manager = makeManager(artists: repo)

    await manager.refresh(force: true)

    XCTAssertEqual(manager.status, .failed)
  }
}
