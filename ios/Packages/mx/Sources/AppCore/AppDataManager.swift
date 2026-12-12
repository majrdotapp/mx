import Auth
import Combine
import CoreData
import Foundation
import GraphQLClient
import Kingfisher
import MediaPlayers
import Models
import SwiftUI
import SwiftyUserDefaults

public enum LoadingStatus: Equatable {
  case notLoaded
  case loading
  case loaded(Date, [Artist])
  case failed
}

@MainActor
public class AppDataManager: ObservableObject {
  public static let shared: AppDataManager = .init(
    artistRepository: ArtistService.shared,
    songRepository: SongService.shared,
    playerCache: VideoPlayerCache.shared
  )
  
  public let artistRepository: ArtistRepository
  public let songRepository: SongRepository
  public let playerCache: VideoPlayerCache
  private var cancellables = Set<AnyCancellable>()
  @Published public var status: LoadingStatus = .notLoaded
  @Published public var artists: [Artist] = []
  @Published public var currentArtist: Artist?
  @Published public var currentSong: Song?
  @Published private var followingArtists: Set<UUID> = []
  @Published private var followingSongs: Set<UUID> = []

  // Optimistic follow/unfollow changes. A refresh that started before the
  // mutation landed would otherwise rebuild the sets from stale server data
  // and visibly revert the user's tap. An entry is kept past mutation
  // completion until a refresh that STARTED after the completion rebuilds the
  // sets — an older in-flight refresh's response can still predate the
  // mutation even though the mutation already finished.
  private struct PendingFollow {
    var isFollowing: Bool
    // The last server-confirmed state, carried across overlapping toggles of
    // the same item. A failed mutation rolls back to this — not to the
    // inverse of the failed request, which would be wrong when a follow and
    // an unfollow overlap and both fail.
    var rollbackTo: Bool
    var completedAtGeneration: Int?
    // Identifies the request that owns the entry. Matching only on the
    // desired state is an ABA bug: with rapid toggles, an old request with
    // the same desired state could act on a newer request's entry.
    let requestID: UUID
  }

  private var pendingArtistFollows: [UUID: PendingFollow] = [:]
  private var pendingSongFollows: [UUID: PendingFollow] = [:]

  // One mutation in flight per item: each toggle's task awaits the previous
  // one, and a superseded toggle skips its network call entirely (the newest
  // desired state is the only one sent). This removes the whole class of
  // out-of-order completion races. Entries are small and bounded by the
  // number of items the user toggles in a session.
  private var artistFollowTasks: [UUID: Task<Void, Never>] = [:]
  private var songFollowTasks: [UUID: Task<Void, Never>] = [:]

  // Bumped on every refresh and on sign-out, so a response that was in flight
  // when the state was reset can detect it and publish nothing.
  private var refreshGeneration = 0

  // Counts refreshes in flight, so shouldRefresh() refuses a redundant one.
  // A count, not a flag: with overlapping refreshes, a superseded request's
  // exit must not report idle while the newer one is still awaiting.
  private var refreshesInFlight = 0
  private var isRefreshing: Bool { refreshesInFlight > 0 }

  /// Runs a follow mutation serialized behind its predecessor, cascading
  /// cancellation into it. clear() sees only the newest task per item, and
  /// cancelling a task does not cancel the predecessor it is awaiting —
  /// which may be sitting in retry backoff and would otherwise fire under
  /// the next account's token after sign-out.
  private func chained(after previous: Task<Void, Never>?, _ body: @escaping () async -> Void) -> Task<Void, Never> {
    Task {
      await withTaskCancellationHandler {
        // Serialize: run only after the previous mutation for this item
        // settled.
        await previous?.value
        await body()
      } onCancel: {
        previous?.cancel()
      }
    }
  }

  public func toggleFollow(artist: Artist) {
    if self.isFollowing(artist: artist) {
      self.unfollow(artist: artist)
    } else {
      self.follow(artist: artist)
    }
  }
  
  public func toggleFollow(song: Song) {
    if self.isFollowing(song: song) {
      self.unfollow(song: song)
    } else {
      self.follow(song: song)
    }
  }
  
  public func isFollowing(artist: Artist) -> Bool {
    self.followingArtists.contains(artist.id)
  }
  
  public func isFollowing(song: Song) -> Bool {
    self.followingSongs.contains(song.id)
  }
  
  public func follow(artist: Artist) {
    // Carry the confirmed state across overlapping toggles of the same item.
    let rollbackTo = self.pendingArtistFollows[artist.id]?.rollbackTo
      ?? self.followingArtists.contains(artist.id)
    self.followingArtists.insert(artist.id)
    let requestID = UUID()
    self.pendingArtistFollows[artist.id] = PendingFollow(isFollowing: true, rollbackTo: rollbackTo, completedAtGeneration: nil, requestID: requestID)

    let previous = self.artistFollowTasks[artist.id]
    self.artistFollowTasks[artist.id] = chained(after: previous) {
      // Coalesce: if a newer toggle replaced this one while we waited, skip
      // the network call — only the newest desired state is sent.
      guard self.pendingArtistFollows[artist.id]?.requestID == requestID else { return }

      let success = await self.artistRepository.follow(artist: artist)

      if success {
        // The server persisted this state. Even when a newer queued toggle
        // owns the entry now (this request was already in flight when it
        // arrived), this is the confirmed baseline its rollback must use.
        self.pendingArtistFollows[artist.id]?.rollbackTo = true
        guard self.pendingArtistFollows[artist.id]?.requestID == requestID else { return }
        self.pendingArtistFollows[artist.id]?.completedAtGeneration = self.refreshGeneration
      } else {
        guard self.pendingArtistFollows[artist.id]?.requestID == requestID else { return }
        // The mutation never persisted: restore the confirmed state, reading
        // it from the entry — an already-sent superseded mutation may have
        // updated the baseline after this request captured its local copy.
        let confirmed = self.pendingArtistFollows[artist.id]?.rollbackTo ?? rollbackTo
        self.pendingArtistFollows.removeValue(forKey: artist.id)
        if confirmed {
          self.followingArtists.insert(artist.id)
        } else {
          self.followingArtists.remove(artist.id)
        }
      }
    }
  }

  public func follow(song: Song) {
    // Carry the confirmed state across overlapping toggles of the same item.
    let rollbackTo = self.pendingSongFollows[song.id]?.rollbackTo
      ?? self.followingSongs.contains(song.id)
    self.followingSongs.insert(song.id)
    let requestID = UUID()
    self.pendingSongFollows[song.id] = PendingFollow(isFollowing: true, rollbackTo: rollbackTo, completedAtGeneration: nil, requestID: requestID)

    let previous = self.songFollowTasks[song.id]
    self.songFollowTasks[song.id] = chained(after: previous) {
      // Coalesce: if a newer toggle replaced this one while we waited, skip
      // the network call — only the newest desired state is sent.
      guard self.pendingSongFollows[song.id]?.requestID == requestID else { return }

      let success = await self.songRepository.follow(song: song)

      if success {
        // The server persisted this state. Even when a newer queued toggle
        // owns the entry now (this request was already in flight when it
        // arrived), this is the confirmed baseline its rollback must use.
        self.pendingSongFollows[song.id]?.rollbackTo = true
        guard self.pendingSongFollows[song.id]?.requestID == requestID else { return }
        self.pendingSongFollows[song.id]?.completedAtGeneration = self.refreshGeneration
      } else {
        guard self.pendingSongFollows[song.id]?.requestID == requestID else { return }
        // The mutation never persisted: restore the confirmed state, reading
        // it from the entry — an already-sent superseded mutation may have
        // updated the baseline after this request captured its local copy.
        let confirmed = self.pendingSongFollows[song.id]?.rollbackTo ?? rollbackTo
        self.pendingSongFollows.removeValue(forKey: song.id)
        if confirmed {
          self.followingSongs.insert(song.id)
        } else {
          self.followingSongs.remove(song.id)
        }
      }
    }
  }

  public func unfollow(artist: Artist) {
    // Carry the confirmed state across overlapping toggles of the same item.
    let rollbackTo = self.pendingArtistFollows[artist.id]?.rollbackTo
      ?? self.followingArtists.contains(artist.id)
    self.followingArtists.remove(artist.id)
    let requestID = UUID()
    self.pendingArtistFollows[artist.id] = PendingFollow(isFollowing: false, rollbackTo: rollbackTo, completedAtGeneration: nil, requestID: requestID)

    let previous = self.artistFollowTasks[artist.id]
    self.artistFollowTasks[artist.id] = chained(after: previous) {
      // Coalesce: if a newer toggle replaced this one while we waited, skip
      // the network call — only the newest desired state is sent.
      guard self.pendingArtistFollows[artist.id]?.requestID == requestID else { return }

      let success = await self.artistRepository.unfollow(artist: artist)

      if success {
        // The server persisted this state. Even when a newer queued toggle
        // owns the entry now (this request was already in flight when it
        // arrived), this is the confirmed baseline its rollback must use.
        self.pendingArtistFollows[artist.id]?.rollbackTo = false
        guard self.pendingArtistFollows[artist.id]?.requestID == requestID else { return }
        self.pendingArtistFollows[artist.id]?.completedAtGeneration = self.refreshGeneration
      } else {
        guard self.pendingArtistFollows[artist.id]?.requestID == requestID else { return }
        // The mutation never persisted: restore the confirmed state, reading
        // it from the entry — an already-sent superseded mutation may have
        // updated the baseline after this request captured its local copy.
        let confirmed = self.pendingArtistFollows[artist.id]?.rollbackTo ?? rollbackTo
        self.pendingArtistFollows.removeValue(forKey: artist.id)
        if confirmed {
          self.followingArtists.insert(artist.id)
        } else {
          self.followingArtists.remove(artist.id)
        }
      }
    }
  }

  public func unfollow(song: Song) {
    // Carry the confirmed state across overlapping toggles of the same item.
    let rollbackTo = self.pendingSongFollows[song.id]?.rollbackTo
      ?? self.followingSongs.contains(song.id)
    self.followingSongs.remove(song.id)
    let requestID = UUID()
    self.pendingSongFollows[song.id] = PendingFollow(isFollowing: false, rollbackTo: rollbackTo, completedAtGeneration: nil, requestID: requestID)

    let previous = self.songFollowTasks[song.id]
    self.songFollowTasks[song.id] = chained(after: previous) {
      // Coalesce: if a newer toggle replaced this one while we waited, skip
      // the network call — only the newest desired state is sent.
      guard self.pendingSongFollows[song.id]?.requestID == requestID else { return }

      let success = await self.songRepository.unfollow(song: song)

      if success {
        // The server persisted this state. Even when a newer queued toggle
        // owns the entry now (this request was already in flight when it
        // arrived), this is the confirmed baseline its rollback must use.
        self.pendingSongFollows[song.id]?.rollbackTo = false
        guard self.pendingSongFollows[song.id]?.requestID == requestID else { return }
        self.pendingSongFollows[song.id]?.completedAtGeneration = self.refreshGeneration
      } else {
        guard self.pendingSongFollows[song.id]?.requestID == requestID else { return }
        // The mutation never persisted: restore the confirmed state, reading
        // it from the entry — an already-sent superseded mutation may have
        // updated the baseline after this request captured its local copy.
        let confirmed = self.pendingSongFollows[song.id]?.rollbackTo ?? rollbackTo
        self.pendingSongFollows.removeValue(forKey: song.id)
        if confirmed {
          self.followingSongs.insert(song.id)
        } else {
          self.followingSongs.remove(song.id)
        }
      }
    }
  }
  
  /// Drops all per-user in-memory state. Runs on sign-out so the next
  /// account's first render shows a loading state instead of flashing the
  /// previous account's feed while its own refresh is in flight. Bumping the
  /// generation makes any in-flight refresh or page fetch discard its result.
  public func clear() {
    self.refreshGeneration &+= 1
    self.status = .notLoaded
    self.artists = []
    self.currentArtist = nil
    self.currentSong = nil
    self.followingArtists = []
    self.followingSongs = []
    self.pendingArtistFollows = [:]
    self.pendingSongFollows = [:]
    // Cancel before dropping the handles: discarding an unstructured task
    // does not stop it. A mutation sitting in retry backoff would otherwise
    // fire after the next account signs in — AuthURLProtocol attaches
    // whatever token is current, so the previous account's follow would
    // execute against the new account. Cancellation propagates into the
    // retrying mutation via awaitCancellable; the cancelled task then takes
    // its failure path, where the emptied pending dictionaries stop any
    // state writes.
    for task in self.artistFollowTasks.values { task.cancel() }
    for task in self.songFollowTasks.values { task.cancel() }
    self.artistFollowTasks = [:]
    self.songFollowTasks = [:]
  }

  /// Makes an artist fetched on its own (a search result, a link, a profile)
  /// part of the loaded state, so follow state, deep links and the purchase
  /// overlay find it. Appending keeps the server's order for the first page;
  /// a duplicate id is ignored, and the next refresh replaces the list.
  public func adopt(artist: Artist) {
    guard !artists.contains(where: { $0.id == artist.id }) else { return }
    artists.append(artist)

    // Follow state lives in the manager's sets, not on the models —
    // isFollowing(artist:)/isFollowing(song:) consult only these. Without
    // reconciling, an already-followed off-page artist renders unfollowed
    // and the next tap sends a second follow instead of an unfollow.
    if artist.isFollowing == true {
      followingArtists.insert(artist.id)
    }
    for song in artist.songs where song.isFollowing == true {
      followingSongs.insert(song.id)
    }
  }

  /// Takes a song's server follow state into `followingSongs`, for a song
  /// fetched on its own (Discover opens songs whose artist is not loaded).
  /// FollowSongButton reads only the set, so without this a followed song
  /// shows unfollowed and the next tap sends a second follow. A follow or
  /// unfollow still in flight wins over the fetched value.
  public func adopt(song: Song) {
    guard pendingSongFollows[song.id] == nil, let isFollowing = song.isFollowing else { return }
    if isFollowing {
      followingSongs.insert(song.id)
    } else {
      followingSongs.remove(song.id)
    }
  }

  /// The artist and song a link names, by slug: from the loaded artists when
  /// they hold both, otherwise from the network. Shared links name any
  /// artist, and only the first page is ever loaded, so most resolve here by
  /// fetch. The song is fetched uncapped, so a linked post or track older
  /// than the feed's capped window is in it.
  ///
  /// A fetched artist is not adopted into `artists`: its songs carry only
  /// preview content, and a later lookup must not find that copy instead of
  /// fetching the full one. Its song's follow state is adopted.
  public func resolve(artistSlug: String, songSlug: String) async -> (artist: Artist, song: Song)? {
    if let artist = artists.first(where: { $0.slug == artistSlug }),
       let song = artist.songs.first(where: { $0.slug == songSlug })
    {
      return (artist, song)
    }

    let generation = self.refreshGeneration
    guard let artist = await artistRepository.getArtist(slug: artistSlug, withSong: songSlug, limit: 1),
          let song = await songRepository.getSong(artistSlug: artistSlug, songSlug: songSlug),
          // A sign-out during the fetch: the song carries the previous
          // account's entitlements.
          generation == self.refreshGeneration
    else { return nil }

    adopt(song: song)
    return (artist, song)
  }

  /// How long a successful load stays fresh. An unforced refresh inside this
  /// window is a no-op, so foregrounding the app seconds after backgrounding
  /// it doesn't re-download the whole feed. Pull-to-refresh and other explicit
  /// user actions bypass this via `refresh(force: true)`.
  static let refreshStaleness: TimeInterval = 120

  /// How many artists `refresh()` loads. Only the first page is ever loaded:
  /// Discover is a feed of posts now, not of artists. This list backs follow
  /// state, Search's pinned artists, and deep-link lookups; anything outside
  /// it is fetched by id or slug and adopted. Passed explicitly so the
  /// payload stays under the client's control.
  static let feedPageSize = 5

  public func shouldRefresh() -> Bool {
    // we shouldn't try to refresh if we're not authenticated
    guard case .authenticated = AuthClient.shared.state else { return false }

    // A refresh already in flight makes another one redundant — scenePhase
    // changes and auth churn can fire several unforced refreshes back to back.
    guard !self.isRefreshing else { return false }

    switch self.status {
    case .notLoaded:
      return true
    case .loading:
      return false
    case .failed:
      return true
    case let .loaded(loadedAt, _):
      return Date().timeIntervalSince(loadedAt) >= Self.refreshStaleness
    }
  }
  
  public func refresh(songID: UUID) async -> Song? {
    print("refreshing songID: \(songID)")
    // Same generation guard as the full refresh: a response
    // that spans a sign-out (or a full refresh) must not publish. Without it,
    // a delayed response authenticated as the previous account could insert
    // that account's entitlements into the new account's feed, and a delayed
    // failure could overwrite the new account's loaded status with .failed.
    let generation = self.refreshGeneration
    guard let song = await songRepository.getSong(id: songID) else {
      guard generation == self.refreshGeneration else { return nil }
      // This runs right after a purchase. LoadingView maps .failed to the
      // full-screen Offline view, so downgrading a loaded feed here would
      // show a paying customer an error screen. Keep the feed; only report
      // failure when there is nothing loaded to show instead.
      if case .loaded = self.status {} else { self.status = .failed }
      return nil
    }

    guard generation == self.refreshGeneration else { return nil }

    self.artists = self.artists.map { a in
      if a.songs.contains(where: { s in s.id == songID }) {
        return Artist(
          id: a.id,
          createdAt: a.createdAt,
          updatedAt: a.updatedAt,
          name: a.name,
          slug: a.slug,
          storeURL: a.storeURL,
          commerceEnabled: a.commerceEnabled,
          songs: a.songs.map { s in
            if s.id == song.id {
              return song
            } else {
              return s
            }
          },
          coverImage: a.coverImage,
          coverVideo: a.coverVideo,
          isFollowing: a.isFollowing
        )
      } else {
        return a
      }
    }
    
    return song
  }
  
  public func refresh(force: Bool = false) async {
    print("refreshing...")
    
    guard force || self.shouldRefresh() else {
      print("refusing to refresh due to shouldRefresh rules")
      return
    }

    // Mark a new generation (so a fetch already in flight discards its stale
    // page) and block new fetches for the duration of the refresh. Capture
    // the generation BEFORE awaiting: it is this response's identity.
    self.refreshGeneration &+= 1
    let generation = self.refreshGeneration
    self.refreshesInFlight += 1
    defer { self.refreshesInFlight -= 1 }

    let results = await artistRepository.fetch(first: Self.feedPageSize, after: nil)

    // A newer refresh started while this one was in flight. Its result is
    // authoritative — a superseded request publishes nothing: applying its
    // stale data would revert confirmed state, and publishing its failure
    // would overwrite the newer refresh's .loaded with .failed.
    guard generation == self.refreshGeneration else {
      return
    }

    guard let results else {
      print("refresh failed")
      // LoadingView maps .failed to the full-screen Offline view and fires
      // refresh() on every foreground, so downgrading a loaded status here
      // would wipe a working feed (and its scroll position) over a brief
      // signal drop. The stale feed is strictly better than an error screen;
      // only report failure when there is nothing loaded to show.
      if case .loaded = self.status {} else { self.status = .failed }
      return
    }

    self.artists = results.edges.map(\.node)

    // Rebuild from server state, then re-apply optimistic changes so a
    // mid-refresh follow tap doesn't visibly revert. Afterwards, drop entries
    // whose mutation completed before THIS refresh started — this response
    // reflects them. Entries that completed during this refresh stay, because
    // the response may still predate the mutation.

    var serverArtistFollows = Set(self.artists.filter { $0.isFollowing == true }.map { $0.id })
    for (id, pending) in self.pendingArtistFollows {
      if pending.isFollowing { serverArtistFollows.insert(id) } else { serverArtistFollows.remove(id) }
    }
    self.followingArtists = serverArtistFollows
    self.pendingArtistFollows = self.pendingArtistFollows.filter { _, pending in
      pending.completedAtGeneration == nil || pending.completedAtGeneration! >= generation
    }

    var serverSongFollows = Set(self.artists.flatMap { $0.songs }.filter { $0.isFollowing == true }.map { $0.id })
    for (id, pending) in self.pendingSongFollows {
      if pending.isFollowing { serverSongFollows.insert(id) } else { serverSongFollows.remove(id) }
    }
    self.followingSongs = serverSongFollows
    self.pendingSongFollows = self.pendingSongFollows.filter { _, pending in
      pending.completedAtGeneration == nil || pending.completedAtGeneration! >= generation
    }
    
    // FIXME: why are we duplicating the artists here on self.status as well as self.artists?
    self.status = .loaded(Date(), self.artists)
  }
  
  
  public func preloadMedia(for artists: [Artist]) async {
    // preload media for artists in parallel
    await withTaskGroup(of: Void.self) { group in
      for artist in artists {
        group.addTask {
          await self.preloadMedia(for: artist)
        }
      }
    }
  }
  
  public func preloadMedia(for artist: Artist) async {
    // preload artist video if there is one
    if let video = artist.coverVideo {
      print("AppDataManager preloading video for artist: \(artist.id)")
      self.playerCache.prefetchAsset(forItem: video)
    } else if let coverImageURL = artist.coverImage?.url {
      // no video, preload artist image
      print("AppDataManager preloading image for artist: \(artist.id)")
        
      KingfisherManager.shared.retrieveImage(
        with: KF.ImageResource(downloadURL: coverImageURL),
        options: nil,
        progressBlock: nil
      ) { _ in }
    }

    for song in artist.songs {
      if let coverImageURL = song.coverImage?.url {
        KingfisherManager.shared.retrieveImage(
          with: KF.ImageResource(downloadURL: coverImageURL),
          options: nil,
          progressBlock: nil
        ) { _ in }
      }
    }
  }
  
  private func prefetchImages(song: Song, n: Int = 3) async {
    let urls: [URL] = Array(
      song.posts
        .filter { $0.image?.url != nil }
        .map { $0.image!.url! }
        .prefix(n)
    )

    let prefetcher = ImagePrefetcher(urls: urls) { _, _, completedResources in
      print("These resources are prefetched: \(completedResources)")
    }

    prefetcher.start()
  }
  
  private func prefetchVideos(song: Song, n: Int = 3) async {
    song.posts
      .filter { $0.video?.url != nil }
      .map { $0.video! }
      .prefix(n)
      .forEach { self.playerCache.prefetchAsset(forItem: $0) }
  }
  
  public func pretchPosts(song: Song, n: Int = 3) async {
    let images = Task { await self.prefetchImages(song: song, n: n) }
    let videos = Task { await self.prefetchVideos(song: song, n: n) }
    
    await images.value
    await videos.value
  }
  
  public func purchaseSuccess(songID: UUID) async {
    print("Store: purchase success")
    
    guard let song = await self.refresh(songID: songID) else { return }

    // Always adopt the unlocked song. Discover opens songs whose artist is not
    // in the loaded `artists` page, and the purchase overlay resolves the live
    // song through `currentSong` when the catalogue does not hold it. Gating
    // this on the artist left a paying fan behind the overlay.
    self.currentSong = song
    if let artist = artists.first(where: { $0.id == song.artistID }) {
      self.currentArtist = artist
    }
  }
  
  /// - Parameter autoRefresh: whether to load on construction. The app always
  ///   wants this. Tests do not: the task races whatever the test body does
  ///   next, and it takes the unforced path through `shouldRefresh()`, which
  ///   builds `AuthClient.shared` — a trap outside an app bundle, where
  ///   `Configuration.identityURL` is empty and `AuthClient` force-unwraps it.
  public init(
    artistRepository: ArtistRepository,
    songRepository: SongRepository,
    playerCache: VideoPlayerCache,
    autoRefresh: Bool = true
  ) {
    print("AppDataManager init")
    self.artistRepository = artistRepository
    self.songRepository = songRepository
    self.playerCache = playerCache

    if autoRefresh {
      Task {
        await self.refresh()
      }
    }

    // The notification posts from the StoreKit transaction listener's detached
    // task; hop to the main actor before touching this @MainActor class.
    // Route to the subscribing instance, not the singleton, so injected
    // managers (tests, previews) refresh themselves.
    NotificationCenter.default.publisher(for: Notification.Name("app.majr.purchase.success"))
      .sink { [weak self] notification in
        let songID = notification.userInfo?["songID"] as? UUID
        Task { @MainActor [weak self] in
          print("Store: purchase success")
          guard let songID else { return }
          await self?.purchaseSuccess(songID: songID)
        }
      }
      .store(in: &cancellables)
  }
  
  public func selectSong(song: Song?) {
    guard let song = song else { return }
    
    self.currentSong = song
    Defaults.artistSongSelection["\(song.artistID)"] = "\(song.id.uuidString)"
  }
  
  // Select by identity rather than by position. A refresh replaces `artists`
  // wholesale (a fresh first page, ordered by updatedAt), so an index captured
  // before it can name a different artist afterwards. Callers that already
  // know which artist is on screen must use this, not selectArtist(index:).
  @discardableResult
  public func select(artist: Artist) -> (Artist, Song?) {
    self.currentArtist = artist
    let song = self.artistLastSelectedSong(artist: artist)
    self.currentSong = song

    return (artist, song)
  }

  public func selectArtist(index: Int) -> (Artist?, Song?)? {
    guard let artist = self.artists[safe: index] else { return nil }

    return self.select(artist: artist)
  }
  
  public func artistLastSelectedSong(artist: Artist?) -> Song? {
    guard let artist = artist else { return nil }
    return artist.songs.first(
      where: { $0.id.uuidString == Defaults.artistSongSelection["\(artist.id)"] }
    ) ?? artist.songs.first
  }
}
