import Models
import XCTest

@testable import AppCore

/// What happens after a purchase succeeds.
///
/// The customer-visible promise is narrow and absolute: money changes hands,
/// and the thing they bought is unlocked without a relaunch. That means the
/// refreshed song has to reach both the catalogue in `artists` and whatever is
/// currently on screen.
@MainActor
final class AppDataManagerPurchaseTests: XCTestCase {
  private func makeManager(
    songs: SongRepositoryStub
  ) -> AppDataManager {
    AppDataManager(
      artistRepository: ArtistRepositoryStub(),
      songRepository: songs,
      playerCache: VideoPlayerCache(),
      autoRefresh: false
    )
  }

  func testPurchaseUnlocksTheSongInTheCatalogue() async {
    let artistID = UUID()
    let songID = UUID()

    let locked = Song.fixture(
      id: songID,
      artistID: artistID,
      title: "premium track",
      userHasEntitlement: false
    )
    let unlocked = Song.fixture(
      id: songID,
      artistID: artistID,
      title: "premium track",
      userHasEntitlement: true
    )

    let songs = SongRepositoryStub()
    songs.songsByID = [songID: unlocked]

    let manager = makeManager(songs: songs)
    manager.artists = [
      .fixture(id: artistID, name: "Distant Cowboy", songs: [locked]),
    ]

    await manager.purchaseSuccess(songID: songID)

    XCTAssertEqual(
      manager.artists.first?.songs.first?.userHasEntitlement,
      true,
      "The catalogue copy must reflect the purchase, or the song relocks on the next render"
    )
    XCTAssertEqual(manager.currentSong?.id, songID)
    XCTAssertEqual(manager.currentSong?.userHasEntitlement, true)
    XCTAssertEqual(manager.currentArtist?.id, artistID)
  }

  func testPurchaseLeavesOtherArtistsUntouched() async {
    let buyerID = UUID()
    let songID = UUID()
    let bystanderID = UUID()

    let locked = Song.fixture(id: songID, artistID: buyerID, title: "premium", userHasEntitlement: false)
    let unlocked = Song.fixture(id: songID, artistID: buyerID, title: "premium", userHasEntitlement: true)
    let othersSong = Song.fixture(artistID: bystanderID, title: "unrelated")

    let songs = SongRepositoryStub()
    songs.songsByID = [songID: unlocked]

    let manager = makeManager(songs: songs)
    manager.artists = [
      .fixture(id: buyerID, name: "Distant Cowboy", songs: [locked]),
      .fixture(id: bystanderID, name: "ZANDOR", songs: [othersSong]),
    ]

    await manager.purchaseSuccess(songID: songID)

    let bystander = manager.artists.first { $0.id == bystanderID }
    XCTAssertEqual(bystander?.songs.map(\.id), [othersSong.id])
    XCTAssertEqual(bystander?.songs.first?.userHasEntitlement, false)
  }

  func testPurchaseOnlyReplacesTheSongThatWasBought() async {
    let artistID = UUID()
    let boughtID = UUID()

    let bought = Song.fixture(id: boughtID, artistID: artistID, title: "bought", userHasEntitlement: false)
    let sibling = Song.fixture(artistID: artistID, title: "sibling", userHasEntitlement: false)
    let unlocked = Song.fixture(id: boughtID, artistID: artistID, title: "bought", userHasEntitlement: true)

    let songs = SongRepositoryStub()
    songs.songsByID = [boughtID: unlocked]

    let manager = makeManager(songs: songs)
    manager.artists = [
      .fixture(id: artistID, name: "Distant Cowboy", songs: [bought, sibling]),
    ]

    await manager.purchaseSuccess(songID: boughtID)

    let songsNow = manager.artists.first?.songs ?? []
    XCTAssertEqual(songsNow.count, 2)
    XCTAssertEqual(songsNow.first { $0.id == boughtID }?.userHasEntitlement, true)
    XCTAssertEqual(
      songsNow.first { $0.id == sibling.id }?.userHasEntitlement,
      false,
      "A sibling song must not be unlocked as a side effect"
    )
  }

  func testFailedSongRefreshMarksStatusFailed() async {
    let songs = SongRepositoryStub()
    let manager = makeManager(songs: songs)

    let result = await manager.refresh(songID: UUID())

    XCTAssertNil(result)
    XCTAssertEqual(manager.status, .failed)
  }

  /// The single-song refresh runs right after a purchase. Failing it must not
  /// downgrade a loaded feed to .failed — that shows a paying customer the
  /// full-screen Offline view instead of the feed they were just using.
  func testFailedSongRefreshKeepsLoadedStatus() async {
    let songs = SongRepositoryStub()
    let manager = makeManager(songs: songs)
    manager.status = .loaded(Date(), [])

    let result = await manager.refresh(songID: UUID())

    XCTAssertNil(result)
    if case .loaded = manager.status {} else {
      XCTFail("A failed song refresh must not downgrade a loaded feed")
    }
  }

  /// Discover opens songs whose artist is not in the loaded `artists` page.
  /// The unlocked song must still reach `currentSong`, which the purchase
  /// overlay reads when the catalogue does not hold the song.
  func testPurchaseUnlocksEvenWhenTheArtistIsNotLoaded() async {
    let songID = UUID()
    let unlocked = Song.fixture(id: songID, artistID: UUID(), title: "premium", userHasEntitlement: true)

    let songs = SongRepositoryStub()
    songs.songsByID = [songID: unlocked]

    let manager = makeManager(songs: songs)
    manager.artists = []

    await manager.purchaseSuccess(songID: songID)

    XCTAssertEqual(manager.currentSong?.id, songID)
    XCTAssertEqual(manager.currentSong?.userHasEntitlement, true)
    XCTAssertNil(manager.currentArtist, "No artist to select; the song alone is enough to lift the overlay")
  }
}
