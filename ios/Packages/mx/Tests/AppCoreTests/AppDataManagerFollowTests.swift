import Models
import XCTest

@testable import AppCore

/// Follow and unfollow: optimistic state that has to survive a failure and a
/// fast double-tap.
///
/// The manager updates the UI before the network answers, then either keeps
/// that state or rolls it back. Overlapping toggles of the same item are
/// serialised and coalesced so only the newest intent is ever sent.
@MainActor
final class AppDataManagerFollowTests: XCTestCase {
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

  /// The mutation tasks only run once the test suspends, so state that settles
  /// asynchronously has to be waited for rather than asserted inline.
  private func waitUntil(
    _ description: String,
    timeout: TimeInterval = 2,
    file: StaticString = #filePath,
    line: UInt = #line,
    _ condition: () -> Bool
  ) async {
    let deadline = Date().addingTimeInterval(timeout)

    while !condition() {
      guard Date() < deadline else {
        XCTFail("Timed out waiting until \(description)", file: file, line: line)
        return
      }
      await Task.yield()
    }
  }

  // MARK: - Artists

  func testFollowShowsImmediatelyWithoutWaitingForTheNetwork() {
    let repo = ArtistRepositoryStub()
    let manager = makeManager(artists: repo)
    let artist = Artist.fixture(name: "Distant Cowboy")

    XCTAssertFalse(manager.isFollowing(artist: artist))

    manager.follow(artist: artist)

    XCTAssertTrue(
      manager.isFollowing(artist: artist),
      "The tap must register before the request, or the button feels dead"
    )
    XCTAssertTrue(
      repo.followedArtists.isEmpty,
      "The task body cannot have run yet — nothing has suspended"
    )
  }

  func testSuccessfulFollowKeepsTheOptimisticState() async {
    let repo = ArtistRepositoryStub()
    let manager = makeManager(artists: repo)
    let artist = Artist.fixture(name: "Distant Cowboy")

    manager.follow(artist: artist)
    await waitUntil("the follow reaches the repository") {
      repo.followedArtists.contains(artist.id)
    }

    XCTAssertTrue(manager.isFollowing(artist: artist))
  }

  func testFailedFollowRollsBack() async {
    let repo = ArtistRepositoryStub()
    repo.mutationsSucceed = false
    let manager = makeManager(artists: repo)
    let artist = Artist.fixture(name: "Distant Cowboy")

    manager.follow(artist: artist)
    XCTAssertTrue(manager.isFollowing(artist: artist))

    await waitUntil("the failure rolls the follow back") {
      !manager.isFollowing(artist: artist)
    }

    XCTAssertEqual(
      repo.followedArtists,
      [artist.id],
      "The request was still made; only its result was a failure"
    )
  }

  func testFailedUnfollowRestoresTheFollowedState() async {
    let repo = ArtistRepositoryStub()
    let manager = makeManager(artists: repo)
    let artist = Artist.fixture(name: "Distant Cowboy")

    manager.follow(artist: artist)
    await waitUntil("the follow is confirmed") {
      repo.followedArtists.contains(artist.id)
    }

    repo.mutationsSucceed = false
    manager.unfollow(artist: artist)
    XCTAssertFalse(manager.isFollowing(artist: artist))

    await waitUntil("the failed unfollow rolls back to followed") {
      manager.isFollowing(artist: artist)
    }
  }

  /// A double-tap must not send both states. The first request is superseded
  /// before it runs and skips the network entirely, so the server only ever
  /// hears the intent the user landed on.
  func testRapidToggleSendsOnlyTheNewestIntent() async {
    let repo = ArtistRepositoryStub()
    let manager = makeManager(artists: repo)
    let artist = Artist.fixture(name: "Distant Cowboy")

    manager.follow(artist: artist)
    manager.unfollow(artist: artist)

    await waitUntil("the unfollow reaches the repository") {
      repo.unfollowedArtists.contains(artist.id)
    }

    XCTAssertTrue(
      repo.followedArtists.isEmpty,
      "The superseded follow must never reach the network"
    )
    XCTAssertEqual(repo.unfollowedArtists, [artist.id])
    XCTAssertFalse(manager.isFollowing(artist: artist))
  }

  func testToggleFollowFlipsWhicheverWayTheArtistCurrentlySits() async {
    let repo = ArtistRepositoryStub()
    let manager = makeManager(artists: repo)
    let artist = Artist.fixture(name: "Distant Cowboy")

    manager.toggleFollow(artist: artist)
    XCTAssertTrue(manager.isFollowing(artist: artist))

    await waitUntil("the follow settles") {
      repo.followedArtists.contains(artist.id)
    }

    manager.toggleFollow(artist: artist)
    XCTAssertFalse(manager.isFollowing(artist: artist))
  }

  // MARK: - Songs

  func testSongFollowIsOptimisticAndRollsBackOnFailure() async {
    let songs = SongRepositoryStub()
    songs.mutationsSucceed = false
    let manager = makeManager(songs: songs)
    let song = Song.fixture(title: "seven nation army")

    manager.follow(song: song)
    XCTAssertTrue(manager.isFollowing(song: song))

    await waitUntil("the failure rolls the song follow back") {
      !manager.isFollowing(song: song)
    }
  }

  func testSongRapidToggleSendsOnlyTheNewestIntent() async {
    let songs = SongRepositoryStub()
    let manager = makeManager(songs: songs)
    let song = Song.fixture(title: "ball and biscuit")

    manager.follow(song: song)
    manager.unfollow(song: song)

    await waitUntil("the song unfollow reaches the repository") {
      songs.unfollowedSongs.contains(song.id)
    }

    XCTAssertTrue(songs.followedSongs.isEmpty)
    XCTAssertFalse(manager.isFollowing(song: song))
  }

  // MARK: - Songs fetched on their own

  /// Discover opens songs whose artist is not loaded. Their server follow
  /// state must reach the set FollowSongButton reads.
  func testAdoptSongTakesTheServerFollowState() {
    let manager = makeManager()
    var song = Song.fixture(title: "Lantern")
    song.isFollowing = true

    manager.adopt(song: song)
    XCTAssertTrue(manager.isFollowing(song: song))

    song.isFollowing = false
    manager.adopt(song: song)
    XCTAssertFalse(manager.isFollowing(song: song))
  }

  /// A tap still in flight wins over a fetched value that may predate it.
  func testAdoptSongKeepsAPendingFollow() {
    let manager = makeManager()
    var song = Song.fixture(title: "Lantern")
    song.isFollowing = false

    manager.follow(song: song)
    manager.adopt(song: song)

    XCTAssertTrue(manager.isFollowing(song: song))
  }
}
