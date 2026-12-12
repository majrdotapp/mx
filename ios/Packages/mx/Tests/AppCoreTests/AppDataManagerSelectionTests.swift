import Models
import XCTest

@testable import AppCore

/// Selection: which artist and song the app considers current.
///
/// This is where the Discover "swiped into the wrong artist" bug lived. The
/// distinction these tests protect is identity versus position: `artists` is
/// replaced wholesale by a refresh, so an index captured before one can name a
/// different artist after it.
@MainActor
final class AppDataManagerSelectionTests: XCTestCase {
  private func makeManager(
    artists: ArtistRepositoryStub = ArtistRepositoryStub(),
    songs: SongRepositoryStub = SongRepositoryStub()
  ) -> AppDataManager {
    AppDataManager(
      artistRepository: artists,
      songRepository: songs,
      playerCache: VideoPlayerCache(),
      autoRefresh: false
    )
  }

  func testSelectSongSetsCurrentSong() {
    let manager = makeManager()
    let songs: [Song] = [
      .fixture(title: "tripping on a hole in a paper heart"),
      .fixture(title: "ball and biscuit"),
    ]
    manager.currentSong = songs[0]

    manager.selectSong(song: songs[1])

    XCTAssertEqual(manager.currentSong, songs[1])
  }

  func testSelectSongIgnoresNil() {
    let manager = makeManager()
    let song = Song.fixture(title: "seven nation army")
    manager.currentSong = song

    manager.selectSong(song: nil)

    XCTAssertEqual(
      manager.currentSong,
      song,
      "A nil selection should leave the current song alone, not clear it"
    )
  }

  func testSelectArtistByIdentitySetsCurrentArtistAndSong() {
    let manager = makeManager()
    let song = Song.fixture(title: "under the bridge")
    let artist = Artist.fixture(name: "Distant Cowboy", songs: [song])

    let (selected, selectedSong) = manager.select(artist: artist)

    XCTAssertEqual(selected.id, artist.id)
    XCTAssertEqual(manager.currentArtist?.id, artist.id)
    XCTAssertEqual(selectedSong?.id, song.id)
    XCTAssertEqual(manager.currentSong?.id, song.id)
  }

  /// The heart of the wrong-artist bug: the same index names a different
  /// artist once a refresh has reordered the array, while selecting by
  /// identity keeps naming the artist the caller meant.
  func testIdentitySurvivesReorderWhereIndexDoesNot() {
    let manager = makeManager()
    let cowboy = Artist.fixture(name: "Distant Cowboy", songs: [.fixture(title: "a")])
    let zandor = Artist.fixture(name: "ZANDOR", songs: [.fixture(title: "b")])

    manager.artists = [cowboy, zandor]
    XCTAssertEqual(manager.selectArtist(index: 0)?.0?.id, cowboy.id)

    // A refresh reorders the list, as `orderBy: updatedAt desc` does whenever
    // an artist is edited.
    manager.artists = [zandor, cowboy]

    XCTAssertEqual(
      manager.selectArtist(index: 0)?.0?.id,
      zandor.id,
      "Index 0 now names a different artist — this is the trap, not a bug in the test"
    )
    XCTAssertEqual(
      manager.select(artist: cowboy).0.id,
      cowboy.id,
      "Identity selection must still reach the artist the caller meant"
    )
  }

  func testSelectArtistReturnsNilPastTheEndOfTheList() {
    let manager = makeManager()
    manager.artists = [.fixture(name: "Distant Cowboy")]

    XCTAssertNil(
      manager.selectArtist(index: 1),
      "An index past the end must return nil so callers can clear the staged view"
    )
    XCTAssertNil(manager.selectArtist(index: 99))
  }

  /// A negative index names no artist and must not index `artists`.
  func testNegativeIndexReturnsNil() {
    let manager = makeManager()
    manager.artists = [.fixture(name: "Distant Cowboy")]

    XCTAssertNil(manager.selectArtist(index: -1))
  }

  /// Ported from an empty stub in the old ArtistViewModelTests, which
  /// described this behaviour in a comment and never asserted it: pick song 2
  /// for artist A, visit artist B, come back to A, and song 2 should still be
  /// the one waiting. The memory lives in Defaults.artistSongSelection, keyed
  /// by artist, and is read back through artistLastSelectedSong.
  func testSongChoiceIsRememberedPerArtist() {
    let manager = makeManager()

    let artistA = UUID()
    let artistB = UUID()
    let a1 = Song.fixture(artistID: artistA, title: "first from A")
    let a2 = Song.fixture(artistID: artistA, title: "second from A")
    let b1 = Song.fixture(artistID: artistB, title: "first from B")

    let cowboy = Artist.fixture(id: artistA, name: "Distant Cowboy", songs: [a1, a2])
    let zandor = Artist.fixture(id: artistB, name: "ZANDOR", songs: [b1])

    XCTAssertEqual(
      manager.artistLastSelectedSong(artist: cowboy)?.id,
      a1.id,
      "With no prior choice an artist should offer its first song"
    )

    manager.selectSong(song: a2)
    manager.selectSong(song: b1)

    XCTAssertEqual(
      manager.artistLastSelectedSong(artist: cowboy)?.id,
      a2.id,
      "Visiting another artist must not forget this one's choice"
    )
    XCTAssertEqual(manager.artistLastSelectedSong(artist: zandor)?.id, b1.id)
  }

  func testLastSelectedSongFallsBackWhenTheRememberedSongIsGone() {
    let manager = makeManager()

    let artistID = UUID()
    let dropped = Song.fixture(artistID: artistID, title: "unreleased")
    let remaining = Song.fixture(artistID: artistID, title: "still here")

    manager.selectSong(song: dropped)

    // The artist comes back from a refresh without the remembered song.
    let artist = Artist.fixture(id: artistID, name: "Distant Cowboy", songs: [remaining])

    XCTAssertEqual(
      manager.artistLastSelectedSong(artist: artist)?.id,
      remaining.id,
      "A remembered song that no longer exists must fall back, not return nil"
    )
  }

  func testSelectArtistDoesNotMutateWhenIndexIsOutOfRange() {
    let manager = makeManager()
    let cowboy = Artist.fixture(name: "Distant Cowboy", songs: [.fixture(title: "a")])
    manager.artists = [cowboy]
    manager.select(artist: cowboy)

    _ = manager.selectArtist(index: 42)

    XCTAssertEqual(
      manager.currentArtist?.id,
      cowboy.id,
      "A failed lookup must leave the current selection untouched"
    )
  }

  /// `adopt` brings an artist fetched outside the paged feed into the
  /// selectable state. Documented here because `currentArtist` must always name
  /// an artist the Discover collection can display — DiscoverView resolves its
  /// scroll index with `firstIndex(of:)`, value equality rather than id.
  func testAdoptAppendsAnArtistTheFeedHasNotLoaded() {
    let manager = makeManager()
    let existing = Artist.fixture(id: UUID())
    manager.artists = [existing]

    let offPage = Artist.fixture(id: UUID())
    manager.adopt(artist: offPage)

    XCTAssertEqual(
      manager.artists.map(\.id),
      [existing.id, offPage.id],
      "Appending keeps the server's page ordering for what is already loaded"
    )
  }
}
