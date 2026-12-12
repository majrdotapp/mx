import AppCore
import Foundation
import GraphQLClient
import Kingfisher
import Models

/// Warms what the next cards will show, so a swipe lands on a drawn frame.
/// A protocol so tests can count calls without touching the network.
public protocol FeedMediaPrefetching {
  func prefetch(_ post: FeedPost)
}

/// The app's prefetcher: Kingfisher for stills, `VideoPlayerCache` for video.
/// Both are warm-only. Their LRU caches reclaim what the fan never reaches,
/// so nothing here has to be cancelled.
public struct FeedMediaPrefetcher: FeedMediaPrefetching {
  public init() {}

  public func prefetch(_ post: FeedPost) {
    switch post.media {
    case let .video(video):
      VideoPlayerCache.shared.prefetchAsset(forItem: video)
      if let poster = video.poster.url { ImagePrefetcher(urls: [poster]).start() }
    case let .images(images):
      // Only the first photo. The rest load when the fan taps through, and
      // most fans swipe on before they do.
      if let url = images.first?.url { ImagePrefetcher(urls: [url]).start() }
    case .none:
      break
    }
  }
}

/// The Discover feed: random posts from every artist, one page at a time.
///
/// Data flow: `discoverPosts` (GraphQL) → `PostFeedRepository` → this model →
/// `DiscoverViewController`'s cells. The model owns the seed, the cursor and
/// the loaded posts. The cells only read the slot they show. In C terms
/// `posts` is an array the model appends to and the cells index into; nothing
/// else writes it.
///
/// One seed per app session. Pull to refresh draws a new one, which is a new
/// shuffle from the top.
@MainActor
public final class DiscoverFeedViewModel: ObservableObject {
  public enum Status: Equatable {
    case idle
    case loading
    case loaded
    /// The first page failed. A failed later page keeps `.loaded` and the
    /// posts on screen; the next scroll retries it.
    case failed
  }

  /// Posts per request. Ten full-screen cards is about a minute of swiping.
  public static let pageSize = 10
  /// Fetch the next page when the fan is this many posts from the end.
  public static let fetchThreshold = 3
  /// How many posts ahead of the visible one to warm.
  public static let prefetchDepth = 2
  /// Full songs kept for Listen. A fan who swipes through hundreds of posts
  /// only needs the ones near the screen.
  static let songCacheLimit = 20

  @Published public private(set) var posts: [FeedPost] = []
  @Published public private(set) var status: Status = .idle
  /// A page after the first failed. The loading slot at the end of the feed
  /// turns into a retry button; `retryNextPage()` clears it.
  @Published public private(set) var nextPageFailed = false

  public private(set) var seed: Double
  public private(set) var hasMore = true

  private var endCursor: String?
  private var isFetching = false
  /// Bumped by every reset. A page that left before the reset belongs to the
  /// old shuffle and must not be appended to the new one.
  private var generation = 0
  private var prefetched: Set<UUID> = []
  /// Bumped only by sign-out. A full song fetched for the previous account
  /// carries its entitlements and must not be cached for the next.
  private var accountGeneration = 0

  private var songs: [UUID: Song] = [:]
  private var songOrder: [UUID] = []
  private var songLoads: [UUID: Task<Song?, Never>] = [:]

  private let repository: PostFeedRepository
  private let songRepository: SongRepository
  private let media: FeedMediaPrefetching
  private let makeSeed: () -> Double
  private var purchaseObserver: NSObjectProtocol?

  /// The app's feed. One per process, so the shuffle and scroll survive the
  /// Discover screen being rebuilt.
  public static let shared = DiscoverFeedViewModel(
    repository: PostFeedService.shared,
    songRepository: SongService.shared
  )

  public init(
    repository: PostFeedRepository,
    songRepository: SongRepository,
    media: FeedMediaPrefetching = FeedMediaPrefetcher(),
    makeSeed: @escaping () -> Double = { Double.random(in: 0 ..< 1) }
  ) {
    self.repository = repository
    self.songRepository = songRepository
    self.media = media
    self.makeSeed = makeSeed
    self.seed = makeSeed()

    // A purchase changes the song's entitlement. Drop the cached copy so the
    // next open, or the next staged Listen, fetches the unlocked one.
    purchaseObserver = NotificationCenter.default.addObserver(
      forName: Notification.Name("app.majr.purchase.success"),
      object: nil,
      queue: .main
    ) { [weak self] notification in
      guard let songID = notification.userInfo?["songID"] as? UUID else { return }
      Task { @MainActor [weak self] in self?.didPurchase(songID: songID) }
    }
  }

  deinit {
    if let purchaseObserver { NotificationCenter.default.removeObserver(purchaseObserver) }
  }

  // MARK: - Paging

  /// Drops everything for sign-out. The next account starts from a new
  /// shuffle and fetches its own songs, with its own entitlements.
  public func reset() {
    generation &+= 1
    accountGeneration &+= 1
    seed = makeSeed()
    endCursor = nil
    hasMore = true
    isFetching = false
    prefetched = []
    posts = []
    status = .idle
    nextPageFailed = false
    songs = [:]
    songOrder = []
    for load in songLoads.values { load.cancel() }
    songLoads = [:]
  }

  /// Loads the first page if nothing is loaded yet. Safe to call on every
  /// appear.
  public func loadIfNeeded() async {
    guard posts.isEmpty, !isFetching else { return }
    await fetchNextPage()
  }

  /// A new shuffle: new seed, empty feed, first page.
  public func refresh() async {
    generation &+= 1
    seed = makeSeed()
    endCursor = nil
    hasMore = true
    isFetching = false
    prefetched = []
    // Keep the old posts on screen until the new page lands, so a pull to
    // refresh on a slow network does not flash an empty feed.
    await fetchNextPage(replacing: true)
  }

  /// Report the post on screen. Fetches the next page when it is near the
  /// end and warms the posts after it.
  /// The fan tapped retry on the loading slot.
  public func retryNextPage() async {
    nextPageFailed = false
    await fetchNextPage()
  }

  public func didShow(index: Int) {
    guard index >= 0 else { return }
    prefetchMedia(after: index)
    prefetchSongs(around: index)

    if index + Self.fetchThreshold >= posts.count {
      Task { await fetchNextPage() }
    }
  }

  private func fetchNextPage(replacing: Bool = false) async {
    guard hasMore, !isFetching else { return }
    isFetching = true
    let generation = self.generation
    if posts.isEmpty || replacing { status = .loading }

    let page = await repository.fetch(seed: seed, first: Self.pageSize, after: endCursor)

    // A refresh started while this page was in the air. Its own fetch owns
    // isFetching now; touch nothing.
    guard generation == self.generation else { return }
    isFetching = false

    guard let page else {
      // Posts already on screen stay there; only an empty feed shows the
      // failure. hasMore is untouched, so the next attempt retries the page.
      status = posts.isEmpty ? .failed : .loaded
      nextPageFailed = !posts.isEmpty && !replacing
      return
    }

    endCursor = page.pageInfo.endCursor
    // The server wraps the shuffle once and then reports no next page. An
    // empty page with hasNextPage set would loop forever, so stop on it too.
    hasMore = page.pageInfo.hasNextPage && !page.edges.isEmpty
    nextPageFailed = false

    let incoming = page.edges.map(\.node)
    if replacing {
      posts = Self.unique(incoming)
    } else {
      // Unique ids are a hard rule for the diffable data source: a duplicate
      // identifier crashes apply(). The keyset cursor should never repeat a
      // post, but one bad page must not take the app down.
      let seen = Set(posts.map(\.id))
      posts.append(contentsOf: Self.unique(incoming).filter { !seen.contains($0.id) })
    }
    status = .loaded

    // A first page has no visible post to report yet, so warm its top.
    if replacing || posts.count == incoming.count {
      prefetchMedia(after: -1)
    }
  }

  private static func unique(_ posts: [FeedPost]) -> [FeedPost] {
    var seen = Set<UUID>()
    return posts.filter { seen.insert($0.id).inserted }
  }

  private func prefetchMedia(after index: Int) {
    let upper = min(index + Self.prefetchDepth, posts.count - 1)
    guard index + 1 <= upper else { return }
    for post in posts[(index + 1) ... upper] where prefetched.insert(post.id).inserted {
      media.prefetch(post)
    }
  }

  // MARK: - Full songs for Listen

  /// Warms the full song for the visible post and the next one, so the
  /// Listen button and the left swipe open without waiting on the network.
  /// Two small requests at most per swipe; the cache drops repeats, and a
  /// post whose song is already cached costs nothing.
  private func prefetchSongs(around index: Int) {
    // The loading slot after the last post reports index == posts.count.
    guard index < posts.count else { return }
    for post in posts[index ..< min(index + 2, posts.count)] where songs[post.song.id] == nil {
      Task { _ = await fullSong(for: post) }
    }
  }

  /// The full song for a card: tracks, posts and lyrics, which the feed query
  /// leaves out. Cached for the last `songCacheLimit` songs, and shared when
  /// two cards ask for the same song at once. Nil when the request failed.
  public func fullSong(for post: FeedPost) async -> Song? {
    let id = post.song.id
    if let song = songs[id] { return song }
    if let load = songLoads[id] { return await load.value }

    let repository = songRepository
    let accountGeneration = self.accountGeneration
    let load = Task { await repository.getSong(id: id) }
    songLoads[id] = load
    let song = await load.value

    // A sign-out reset ran meanwhile: this song carries the previous
    // account's entitlements. Neither cache it nor hand it out.
    guard accountGeneration == self.accountGeneration else { return nil }
    songLoads[id] = nil

    if let song { remember(song) }
    return song
  }

  /// The cached full song, if there is one. Never fetches.
  public func cachedSong(for post: FeedPost) -> Song? {
    songs[post.song.id]
  }

  private func remember(_ song: Song) {
    if songs[song.id] == nil { songOrder.append(song.id) }
    songs[song.id] = song
    while songOrder.count > Self.songCacheLimit {
      songs[songOrder.removeFirst()] = nil
    }
  }

  /// A purchase unlocked this song. Mark its cards owned, so their tags and
  /// the impressions they report say OWNED at once, and drop the cached full
  /// song so the next open fetches the unlocked one.
  func didPurchase(songID: UUID) {
    if posts.contains(where: { $0.song.id == songID }) {
      posts = posts.map { $0.song.id == songID ? $0.purchased() : $0 }
    }
    forget(songID: songID)
  }

  /// A purchase changed this song's entitlement. Drop the cached copy so the
  /// next open fetches the unlocked one.
  public func forget(songID: UUID) {
    songs[songID] = nil
    songOrder.removeAll { $0 == songID }
  }
}
