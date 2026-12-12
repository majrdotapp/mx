import Foundation
import GraphQLClient
import Models

/// Artist repository whose every response the test decides.
///
/// `fetch` is script-driven rather than canned: AppDataManager's hardest logic
/// is what happens across a *sequence* of pages — cursor handling, dedupe, and
/// the generation guard that makes an in-flight page discard itself when a
/// refresh lands underneath it. A stub that returns one fixed page cannot
/// express any of that.
final class ArtistRepositoryStub: ArtistRepository, @unchecked Sendable {
  /// Pages handed out in order, one per `fetch` call. The last one repeats
  /// once exhausted, so a test only scripts as far as it cares about.
  var pages: [Connection<Artist>]

  /// Every (first, after) pair `fetch` was called with, in order. Lets a test
  /// assert the cursor actually travelled, which is a bug this code has had.
  private(set) var fetchCalls: [(first: Int?, after: String?)] = []

  /// Runs before each `fetch` returns, with the call index. Use it to mutate
  /// the manager mid-flight — the only way to reproduce a refresh landing
  /// while a page is in the air.
  var onFetch: ((Int) async -> Void)?

  var followedArtists: [UUID] = []
  var unfollowedArtists: [UUID] = []

  /// When false, mutations report failure so rollback paths can be exercised.
  var mutationsSucceed = true

  init(pages: [Connection<Artist>] = []) {
    self.pages = pages
  }

  /// What `getArtist(slug:...)` returns, keyed by artist slug.
  var artistsBySlug: [String: Artist] = [:]

  func getArtist(slug: String?, withSong songSlug: String?, limit: Int?) async -> Artist? {
    slug.flatMap { artistsBySlug[$0] }
  }

  var artistsByID: [UUID: Artist] = [:]

  func getArtist(id: UUID) async -> Artist? {
    artistsByID[id]
  }

  func fetch(first: Int?, after: String?) async -> Connection<Artist>? {
    let index = fetchCalls.count
    fetchCalls.append((first: first, after: after))

    await onFetch?(index)

    guard !pages.isEmpty else { return nil }

    return pages[min(index, pages.count - 1)]
  }

  @discardableResult
  func follow(artist: Artist) async -> Bool {
    followedArtists.append(artist.id)
    return mutationsSucceed
  }

  @discardableResult
  func unfollow(artist: Artist) async -> Bool {
    unfollowedArtists.append(artist.id)
    return mutationsSucceed
  }
}

final class SongRepositoryStub: SongRepository, @unchecked Sendable {
  var songsByID: [UUID: Song] = [:]

  private(set) var followedSongs: [UUID] = []
  private(set) var unfollowedSongs: [UUID] = []

  var mutationsSucceed = true

  func getSong(id: UUID) async -> Song? {
    songsByID[id]
  }

  /// What `getSong(artistSlug:songSlug:)` returns, keyed "artist/song".
  var songsBySlugs: [String: Song] = [:]

  func getSong(artistSlug: String, songSlug: String) async -> Song? {
    songsBySlugs["\(artistSlug)/\(songSlug)"]
  }

  @discardableResult
  func follow(song: Song) async -> Bool {
    followedSongs.append(song.id)
    return mutationsSucceed
  }

  @discardableResult
  func unfollow(song: Song) async -> Bool {
    unfollowedSongs.append(song.id)
    return mutationsSucceed
  }
}

// MARK: - Building pages

extension Connection where T == Artist {
  /// A page of artists with the cursor bookkeeping filled in, so tests read as
  /// "here are the artists" rather than as connection plumbing.
  static func page(
    _ artists: [Artist],
    hasNextPage: Bool = false,
    endCursor: String? = nil,
    totalCount: Int? = nil
  ) -> Connection<Artist> {
    Connection(
      edges: artists.map { Edge(node: $0, cursor: "cursor-\($0.id.uuidString)") },
      pageInfo: PageInfo(
        hasNextPage: hasNextPage,
        endCursor: endCursor ?? artists.last.map { "cursor-\($0.id.uuidString)" }
      ),
      totalCount: totalCount ?? artists.count
    )
  }
}
