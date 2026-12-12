import Models
import XCTest

@testable import Discover
import GraphQLClient

/// The Discover feed: paging, dedupe, refresh, prefetch, and the full-song
/// cache Listen reads from. The repository is scripted, so each test decides
/// exactly which pages come back and when.
@MainActor
final class DiscoverFeedViewModelTests: XCTestCase {
  // MARK: - Fixtures

  private func card(_ title: String = "post", songID: UUID = UUID()) -> FeedPost {
    let artist = Artist.fixture(name: "Distant Cowboy")
    var song = Song.fixture(id: songID, artistID: artist.id, title: "Lantern")
    song.tracks = []
    let post = Post.fixture(title: title)
    return FeedPost(post: post, song: song, artist: artist)
  }

  private func page(_ posts: [FeedPost], hasNextPage: Bool = true) -> Connection<FeedPost> {
    Connection(
      edges: posts.map { Edge(node: $0, cursor: "c-\($0.id)") },
      pageInfo: PageInfo(hasNextPage: hasNextPage, endCursor: posts.last.map { "c-\($0.id)" }),
      totalCount: 0
    )
  }

  private func makeModel(
    feed: PostFeedRepositoryStub,
    songs: SongRepositoryStub = SongRepositoryStub(),
    media: MediaPrefetchSpy = MediaPrefetchSpy(),
    seeds: [Double] = [0.25, 0.75]
  ) -> DiscoverFeedViewModel {
    var remaining = seeds
    return DiscoverFeedViewModel(
      repository: feed,
      songRepository: songs,
      media: media,
      makeSeed: { remaining.isEmpty ? 0.5 : remaining.removeFirst() }
    )
  }

  /// Lets the unstructured page fetch that didShow starts run to the end.
  private func settle() async {
    for _ in 0 ..< 20 { await Task.yield() }
  }

  // MARK: - Paging

  func testFirstLoadAsksForAPageWithTheSessionSeed() async {
    let feed = PostFeedRepositoryStub(pages: [page([card(), card()])])
    let model = makeModel(feed: feed)

    await model.loadIfNeeded()

    XCTAssertEqual(model.posts.count, 2)
    XCTAssertEqual(model.status, .loaded)
    XCTAssertEqual(feed.calls.count, 1)
    XCTAssertEqual(feed.calls[0].seed, 0.25)
    XCTAssertEqual(feed.calls[0].first, DiscoverFeedViewModel.pageSize)
    XCTAssertNil(feed.calls[0].after)
  }

  func testLoadIfNeededDoesNothingOnceLoaded() async {
    let feed = PostFeedRepositoryStub(pages: [page([card()])])
    let model = makeModel(feed: feed)

    await model.loadIfNeeded()
    await model.loadIfNeeded()

    XCTAssertEqual(feed.calls.count, 1)
  }

  func testNextPageCarriesTheCursorAndSameSeed() async {
    let first = (0 ..< 5).map { _ in card() }
    let feed = PostFeedRepositoryStub(pages: [page(first), page([card()])])
    let model = makeModel(feed: feed)
    await model.loadIfNeeded()

    // 2 + threshold 3 >= 5 posts, so this is near the end.
    model.didShow(index: 2)
    await feed.waitForCalls(2)
    await settle()

    XCTAssertEqual(feed.calls[1].after, "c-\(first.last!.id)")
    XCTAssertEqual(feed.calls[1].seed, 0.25)
    XCTAssertEqual(model.posts.count, 6)
  }

  func testNoFetchWhileFarFromTheEnd() async {
    let feed = PostFeedRepositoryStub(pages: [page((0 ..< 10).map { _ in card() })])
    let model = makeModel(feed: feed)
    await model.loadIfNeeded()

    model.didShow(index: 1)
    await settle()

    XCTAssertEqual(feed.calls.count, 1)
  }

  func testStopsAtTheLastPage() async {
    let feed = PostFeedRepositoryStub(pages: [page([card()], hasNextPage: false)])
    let model = makeModel(feed: feed)
    await model.loadIfNeeded()

    model.didShow(index: 0)
    await settle()

    XCTAssertFalse(model.hasMore)
    XCTAssertEqual(feed.calls.count, 1)
  }

  func testEmptyPageStopsPagingEvenWhenTheServerSaysMore() async {
    let feed = PostFeedRepositoryStub(pages: [page([], hasNextPage: true)])
    let model = makeModel(feed: feed)
    await model.loadIfNeeded()

    XCTAssertFalse(model.hasMore, "An empty page that claims more would loop forever")
  }

  func testDuplicatePostsAreDropped() async {
    let repeated = card()
    let feed = PostFeedRepositoryStub(pages: [
      page([repeated, repeated, card()]),
      page([repeated, card()]),
    ])
    let model = makeModel(feed: feed)
    await model.loadIfNeeded()
    model.didShow(index: 1)
    await feed.waitForCalls(2)
    await settle()

    XCTAssertEqual(model.posts.count, 3)
    XCTAssertEqual(Set(model.posts.map(\.id)).count, model.posts.count)
  }

  func testFailedFirstPageReportsFailureAndRetries() async {
    let feed = PostFeedRepositoryStub(pages: [])
    let model = makeModel(feed: feed)

    await model.loadIfNeeded()
    XCTAssertEqual(model.status, .failed)
    XCTAssertTrue(model.hasMore)

    feed.pages = [page([card()])]
    await model.loadIfNeeded()
    XCTAssertEqual(model.status, .loaded)
    XCTAssertEqual(model.posts.count, 1)
  }

  func testFailedLaterPageFlagsRetryAndRetryRecovers() async {
    let feed = PostFeedRepositoryStub(pages: [page((0 ..< 3).map { _ in card() })])
    let model = makeModel(feed: feed)
    await model.loadIfNeeded()

    feed.pages = []
    model.didShow(index: 2)
    await feed.waitForCalls(2)
    await settle()

    XCTAssertTrue(model.nextPageFailed)
    XCTAssertEqual(model.status, .loaded, "Posts on screen stay on screen")
    XCTAssertEqual(model.posts.count, 3)

    feed.pages = [page([card()])]
    await model.retryNextPage()

    XCTAssertFalse(model.nextPageFailed)
    XCTAssertEqual(model.posts.count, 4)
  }

  func testFailedFirstPageIsNotALaterPageFailure() async {
    let model = makeModel(feed: PostFeedRepositoryStub(pages: []))
    await model.loadIfNeeded()

    XCTAssertFalse(model.nextPageFailed)
    XCTAssertEqual(model.status, .failed)
  }

  // MARK: - Refresh

  func testRefreshDrawsANewSeedAndReplacesThePosts() async {
    let old = card("old")
    let new = card("new")
    let feed = PostFeedRepositoryStub(pages: [page([old]), page([new])])
    let model = makeModel(feed: feed)
    await model.loadIfNeeded()

    await model.refresh()

    XCTAssertEqual(model.seed, 0.75)
    XCTAssertEqual(feed.calls[1].seed, 0.75)
    XCTAssertNil(feed.calls[1].after, "A new shuffle starts from the top")
    XCTAssertEqual(model.posts.map(\.id), [new.id])
  }

  func testFailedRefreshKeepsThePostsOnScreen() async {
    let old = card()
    let feed = PostFeedRepositoryStub(pages: [page([old])])
    let model = makeModel(feed: feed)
    await model.loadIfNeeded()

    feed.pages = []
    await model.refresh()

    XCTAssertEqual(model.posts.map(\.id), [old.id])
    XCTAssertEqual(model.status, .loaded)
  }

  func testPageFromTheOldShuffleIsDiscardedAfterRefresh() async {
    let stale = card("stale")
    let fresh = card("fresh")
    let feed = PostFeedRepositoryStub(pages: [
      page((0 ..< 4).map { _ in card() }),
      page([stale]),
      page([fresh]),
    ])
    let model = makeModel(feed: feed)
    await model.loadIfNeeded()

    // Hold the second page in the air, refresh underneath it, then let it land.
    let gate = feed.holdNextCall()
    model.didShow(index: 3)
    await feed.waitForCalls(2)
    await model.refresh()
    gate.open()
    await settle()

    XCTAssertEqual(model.posts.map(\.id), [fresh.id])
  }

  // MARK: - Prefetch

  func testFirstPageWarmsTheTopPosts() async {
    let posts = (0 ..< 5).map { _ in card() }
    let media = MediaPrefetchSpy()
    let model = makeModel(feed: PostFeedRepositoryStub(pages: [page(posts)]), media: media)

    await model.loadIfNeeded()

    XCTAssertEqual(media.prefetched, Array(posts.prefix(DiscoverFeedViewModel.prefetchDepth).map(\.id)))
  }

  func testShowingAPostWarmsTheNextOnesOnce() async {
    let posts = (0 ..< 10).map { _ in card() }
    let media = MediaPrefetchSpy()
    let model = makeModel(feed: PostFeedRepositoryStub(pages: [page(posts)]), media: media)
    await model.loadIfNeeded()

    model.didShow(index: 1)
    model.didShow(index: 1)

    XCTAssertEqual(media.prefetched, posts.prefix(4).map(\.id))
  }

  // MARK: - Full songs

  func testFullSongIsFetchedOnceAndCached() async {
    let songID = UUID()
    let songs = SongRepositoryStub()
    songs.songsByID[songID] = .fixture(id: songID, title: "Lantern (full)")
    let post = card(songID: songID)
    let model = makeModel(feed: PostFeedRepositoryStub(pages: [page([post])]), songs: songs)

    let first = await model.fullSong(for: post)
    songs.songsByID[songID] = nil
    let second = await model.fullSong(for: post)

    XCTAssertEqual(first?.title, "Lantern (full)")
    XCTAssertEqual(second?.title, "Lantern (full)", "The second call reads the cache")
    XCTAssertEqual(model.cachedSong(for: post)?.id, songID)
  }

  func testForgetDropsTheCachedSong() async {
    let songID = UUID()
    let songs = SongRepositoryStub()
    songs.songsByID[songID] = .fixture(id: songID, title: "Lantern")
    let post = card(songID: songID)
    let model = makeModel(feed: PostFeedRepositoryStub(pages: []), songs: songs)

    _ = await model.fullSong(for: post)
    model.forget(songID: songID)

    XCTAssertNil(model.cachedSong(for: post))
  }

  func testPurchaseDropsTheCachedSong() async {
    let songID = UUID()
    let songs = SongRepositoryStub()
    songs.songsByID[songID] = .fixture(id: songID, title: "Lantern")
    let post = card(songID: songID)
    let model = makeModel(feed: PostFeedRepositoryStub(pages: []), songs: songs)
    _ = await model.fullSong(for: post)

    NotificationCenter.default.post(
      name: Notification.Name("app.majr.purchase.success"),
      object: nil,
      userInfo: ["songID": songID]
    )
    for _ in 0 ..< 20 { await Task.yield() }

    XCTAssertNil(model.cachedSong(for: post), "The locked copy must not outlive the purchase")
  }

  func testShowingAPostWarmsItsSongAndTheNextOne() async {
    let songs = SongRepositoryStub()
    let posts = (0 ..< 4).map { _ -> FeedPost in
      let id = UUID()
      songs.songsByID[id] = .fixture(id: id, title: "Lantern")
      return card(songID: id)
    }
    let model = makeModel(feed: PostFeedRepositoryStub(pages: [page(posts, hasNextPage: false)]), songs: songs)
    await model.loadIfNeeded()

    model.didShow(index: 1)
    await settle()

    XCTAssertNil(model.cachedSong(for: posts[0]))
    XCTAssertNotNil(model.cachedSong(for: posts[1]), "The visible post's song is ready for Listen")
    XCTAssertNotNil(model.cachedSong(for: posts[2]), "The next post's song is ready before the swipe")
    XCTAssertNil(model.cachedSong(for: posts[3]))
  }

  /// A bought song's cards must say OWNED at once, not after a refresh.
  func testPurchaseMarksTheSongsCardsOwned() async {
    let songID = UUID()
    let bought = card(songID: songID)
    let other = card()
    let model = makeModel(feed: PostFeedRepositoryStub(pages: [page([bought, other])]))
    await model.loadIfNeeded()
    XCTAssertEqual(FeedLabels.tag(for: model.posts[0]), .locked)

    NotificationCenter.default.post(
      name: Notification.Name("app.majr.purchase.success"),
      object: nil,
      userInfo: ["songID": songID]
    )
    for _ in 0 ..< 20 { await Task.yield() }

    XCTAssertEqual(FeedLabels.tag(for: model.posts[0]), .owned)
    XCTAssertEqual(FeedLabels.tag(for: model.posts[1]), .locked, "Only the bought song changes")
  }

  func testSongCacheIsBounded() async {
    let songs = SongRepositoryStub()
    let posts = (0 ..< DiscoverFeedViewModel.songCacheLimit + 1).map { _ -> FeedPost in
      let id = UUID()
      songs.songsByID[id] = .fixture(id: id, title: "Lantern")
      return card(songID: id)
    }
    let model = makeModel(feed: PostFeedRepositoryStub(pages: []), songs: songs)

    for post in posts { _ = await model.fullSong(for: post) }

    XCTAssertNil(model.cachedSong(for: posts[0]), "The oldest song leaves first")
    XCTAssertNotNil(model.cachedSong(for: posts.last!))
  }
}

// MARK: - Test doubles

@MainActor
final class PostFeedRepositoryStub: PostFeedRepository {
  /// Pages handed out in order. Empty means every call fails. The last page
  /// repeats once the script runs out.
  var pages: [Connection<FeedPost>]
  private(set) var calls: [(seed: Double, first: Int, after: String?)] = []
  private var gate: Gate?

  init(pages: [Connection<FeedPost>]) {
    self.pages = pages
  }

  final class Gate {
    private var continuation: CheckedContinuation<Void, Never>?
    private var isOpen = false

    func wait() async {
      guard !isOpen else { return }
      await withCheckedContinuation { continuation = $0 }
    }

    func open() {
      isOpen = true
      continuation?.resume()
      continuation = nil
    }
  }

  /// Holds the next call until the returned gate opens.
  func holdNextCall() -> Gate {
    let gate = Gate()
    self.gate = gate
    return gate
  }

  func waitForCalls(_ count: Int) async {
    for _ in 0 ..< 100 where calls.count < count {
      await Task.yield()
    }
  }

  func fetch(seed: Double, first: Int, after: String?) async -> Connection<FeedPost>? {
    let index = calls.count
    calls.append((seed: seed, first: first, after: after))
    // Pick the page before waiting, so a held call returns what it was
    // scripted to return when it was made.
    let result = pages.isEmpty ? nil : pages[min(index, pages.count - 1)]
    if let gate {
      self.gate = nil
      await gate.wait()
    }
    return result
  }
}

final class MediaPrefetchSpy: FeedMediaPrefetching, @unchecked Sendable {
  private(set) var prefetched: [UUID] = []

  func prefetch(_ post: FeedPost) {
    prefetched.append(post.id)
  }
}

/// The kind line over each card.
final class FeedLabelsTests: XCTestCase {
  private let now = Date(timeIntervalSince1970: 1_000_000_000)

  func testAgeUsesTheLargestWholeUnit() {
    XCTAssertEqual(FeedLabels.age(since: now.addingTimeInterval(-5), now: now), "1M")
    XCTAssertEqual(FeedLabels.age(since: now.addingTimeInterval(-59 * 60), now: now), "59M")
    XCTAssertEqual(FeedLabels.age(since: now.addingTimeInterval(-5 * 3600), now: now), "5H")
    XCTAssertEqual(FeedLabels.age(since: now.addingTimeInterval(-2 * 86400), now: now), "2D")
    XCTAssertEqual(FeedLabels.age(since: now.addingTimeInterval(-15 * 86400), now: now), "2W")
    XCTAssertEqual(FeedLabels.age(since: now.addingTimeInterval(-800 * 86400), now: now), "2Y")
  }

  func testAgeNeverGoesNegative() {
    XCTAssertEqual(FeedLabels.age(since: now.addingTimeInterval(600), now: now), "1M")
  }

  func testKindLineCountsPhotos() {
    let images = [MXImage.fixture(), .fixture(), .fixture()]
    let post = Post.fixture(createdAt: now.addingTimeInterval(-3600), images: images)
    let card = FeedPost(post: post, song: .fixture(title: "Lantern"), artist: .fixture())

    XCTAssertEqual(FeedLabels.kind(for: card, photoIndex: 1, now: now), "PHOTO 2/3 · POSTED 1H AGO")
  }

  // MARK: - Commerce tag

  private func tagged(
    requiresEntitlement: Bool,
    userHasEntitlement: Bool,
    hasExtras: Bool = false
  ) -> FeedPost {
    let song = Song.fixture(
      title: "Lantern",
      requiresEntitlement: requiresEntitlement,
      userHasEntitlement: userHasEntitlement
    )
    return FeedPost(post: .fixture(), song: song, artist: .fixture(), hasExtras: hasExtras)
  }

  func testFreeSongWithExtrasShowsExtras() {
    XCTAssertEqual(FeedLabels.tag(for: tagged(requiresEntitlement: false, userHasEntitlement: false, hasExtras: true)), .extras)
  }

  func testOwnedWinsOverExtras() {
    XCTAssertEqual(FeedLabels.tag(for: tagged(requiresEntitlement: true, userHasEntitlement: true, hasExtras: true)), .owned)
  }

  func testLockedWinsOverExtras() {
    XCTAssertEqual(FeedLabels.tag(for: tagged(requiresEntitlement: true, userHasEntitlement: false, hasExtras: true)), .locked)
  }

  func testPurchaseKeepsHasExtras() {
    let card = tagged(requiresEntitlement: true, userHasEntitlement: false, hasExtras: true)
    XCTAssertTrue(card.purchased().hasExtras)
  }

  func testOwnedPaidSongIsOwned() {
    XCTAssertEqual(FeedLabels.tag(for: tagged(requiresEntitlement: true, userHasEntitlement: true)), .owned)
  }

  func testUnownedPaidSongIsLocked() {
    XCTAssertEqual(FeedLabels.tag(for: tagged(requiresEntitlement: true, userHasEntitlement: false)), .locked)
  }

  func testFreeSongHasNoTag() {
    XCTAssertEqual(FeedLabels.tag(for: tagged(requiresEntitlement: false, userHasEntitlement: false)), .none)
  }

  // MARK: - Share link

  /// The link must match Routing's `.post` route, or a shared post opens
  /// nothing.
  func testShareURLNamesThePostOnGetMX() {
    let postID = UUID()
    let card = FeedPost(
      post: .fixture(id: postID),
      song: .fixture(title: "Lantern", slug: "lantern"),
      artist: .fixture(name: "ZANDOR", slug: "zandor")
    )

    XCTAssertEqual(
      card.shareURL?.absoluteString,
      "https://getmx.app/zandor/lantern/posts/\(postID.uuidString.lowercased())"
    )
  }
}
