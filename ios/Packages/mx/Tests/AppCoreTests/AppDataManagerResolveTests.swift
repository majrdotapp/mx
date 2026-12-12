import Models
import XCTest

@testable import AppCore

/// Resolving a shared link's slugs. Only the first page of artists is ever
/// loaded, so a link to anyone else must resolve by fetch, or it opens
/// nothing.
@MainActor
final class AppDataManagerResolveTests: XCTestCase {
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

  func testLoadedArtistAndSongResolveWithoutAFetch() async {
    let song = Song.fixture(title: "Lantern")
    let artist = Artist.fixture(name: "Distant Cowboy", slug: "distant-cowboy", songs: [song])
    let manager = makeManager()
    manager.artists = [artist]

    let link = await manager.resolve(artistSlug: "distant-cowboy", songSlug: song.slug)

    XCTAssertEqual(link?.artist.id, artist.id)
    XCTAssertEqual(link?.song.id, song.id)
  }

  func testUnloadedArtistResolvesByFetch() async {
    var song = Song.fixture(title: "Lantern")
    song.isFollowing = true
    let artist = Artist.fixture(name: "ZANDOR", slug: "zandor", songs: [])
    let artists = ArtistRepositoryStub()
    artists.artistsBySlug["zandor"] = artist
    let songs = SongRepositoryStub()
    songs.songsBySlugs["zandor/\(song.slug)"] = song
    let manager = makeManager(artists: artists, songs: songs)

    let link = await manager.resolve(artistSlug: "zandor", songSlug: song.slug)

    XCTAssertEqual(link?.artist.id, artist.id)
    XCTAssertEqual(link?.song.id, song.id)
    XCTAssertTrue(manager.isFollowing(song: song), "The fetched song's follow state is adopted")
    XCTAssertTrue(manager.artists.isEmpty, "A preview-only artist must not enter the loaded list")
  }

  func testMissingSongResolvesToNothing() async {
    let artists = ArtistRepositoryStub()
    artists.artistsBySlug["zandor"] = .fixture(name: "ZANDOR", slug: "zandor")
    let manager = makeManager(artists: artists)

    let link = await manager.resolve(artistSlug: "zandor", songSlug: "nope")

    XCTAssertNil(link)
  }
}
