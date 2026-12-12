import AppCore
import Combine
import Foundation
import Haptics
import Knock
import KnockClient
import MediaPlayers
import Models
import Persistence

@MainActor
class ArtistViewModel: ObservableObject {
  @Published var artist: Artist?
  @Published var player: VideoPlayer?
  @Published var isShowingSongSelector: Bool = false
  @Published var feedItems: [Knock.FeedItem] = []
  // True when a page fetch exhausted its retries. The list renders a retry
  // row from this: without one, the tail row that triggered the failed fetch
  // stays onscreen, never fires `onAppear` again, and every older entry is
  // stranded until the user scrolls away and back or reopens the feed.
  @Published var feedPageLoadFailed = false
  @Published var isZooming = false
  @Published var showAudioControls = false

  var appData: AppDataManager?
  var haptics: HapticGenerator?

  private var knockClient = KnockClient.shared
  private var feedCancellable: AnyCancellable?

  // Cursor for the next What's New page, from the last response's pageInfo.
  // nil means everything is loaded. Main-actor only, like feedItems.
  private var feedAfterCursor: String?
  private var isLoadingMoreFeed = false
  // Ties an in-flight page load to the feed it was started for. An artist
  // change bumps it, so a stale completion can neither append the previous
  // artist's page nor clear the latch a new load already owns.
  private var feedGeneration = 0

  var selectedSong: Song? {
    if let currentSong = appData?.currentSong,
       currentSong.artistID == artist?.id
    {
      return appData?.currentSong
    }

    return appData?.artistLastSelectedSong(artist: artist)
  }

  func handleFollow(artist: Artist) {
    haptics?.generate(.success)
    appData?.toggleFollow(artist: artist)
  }

  var isFollowing: Bool {
    guard let artist = artist,
          let appData = appData
    else {
      return false
    }

    return appData.isFollowing(artist: artist)
  }

  var videoOpacity: Double {
    player?.isReady == true ? 1 : 0
  }

  init(appData: AppDataManager? = nil, haptics: HapticGenerator? = nil, artist: Artist? = nil, player: VideoPlayer? = nil) {
    print("ArtistViewModel init")
    self.appData = appData
    self.haptics = haptics
    self.artist = artist
    self.player = player

    // Refetch on every signal from `KnockClient`: the feed coming up, a
    // `new-message`, and each return to the foreground. Knock 1.x builds the
    // feed manager asynchronously, so `reset(artist:)` usually runs before it
    // exists and its `fetchFeed()` returns immediately — this is what fills the
    // feed in that case, and an empty feed hides the What's New button, so
    // there is otherwise no way in to trigger a fetch.
    feedCancellable = knockClient.$feedRefreshToken
      .sink { [weak self] _ in
        self?.fetchFeed()
      }
  }

  func handleSelectSong(song: Song) {
    isShowingSongSelector = false
    appData?.selectSong(song: song)

    guard let appData = appData else { return }

//    ViewRouter.shared.quickPlay()
  }

  func showSongSelector() {
    isShowingSongSelector = true
    haptics?.tick(intensity: 0.75, sharpness: 0.5)
  }

  func hideSongSelector() {
    isShowingSongSelector = false
  }

  func reset(artist: Artist? = nil, player: VideoPlayer? = nil) {
    // Only the artist change should touch the feed. Reconfiguring the same
    // artist (e.g. a diffable snapshot apply or a player-only change) must keep
    // the existing feedItems so the What's New button doesn't disappear until
    // the next Knock event arrives.
    if artist != self.artist {
      self.artist = artist

      // Drop the previous artist's entries now. The cell keeps one view model
      // and reconfigures it, and fetchFeed() only replaces feedItems when its
      // response lands — so holding them until then shows the What's New button
      // on the artist that just scrolled into view, opening the previous
      // artist's updates.
      feedItems = []
      feedAfterCursor = nil
      feedPageLoadFailed = false
      // Orphan any in-flight page load and release the latch: the previous
      // artist's completion must not block or clobber this artist's paging.
      feedGeneration += 1
      isLoadingMoreFeed = false

      if artist != nil {
        fetchFeed()
      }
    }

    self.player = player
    isShowingSongSelector = false
    isZooming = false
  }

  private func isWithinLast24Hours(_ date: Date?) -> Bool {
    guard let date = date else { return false }
    let now = Date()
    let pastDate = Calendar.current.date(byAdding: .day, value: -1, to: now)
    return date >= pastDate!
  }

  /// Reloads this artist's What's New entries.
  ///
  /// Safe to call from anywhere: the whole body runs on the main actor. The
  /// SDK's completion-handler overload calls back on a background executor, so
  /// assigning `feedItems` from it published from off the main thread and
  /// SwiftUI dropped the update — which is what left the What's New bell hidden
  /// until something else forced the view to rebuild.
  func fetchFeed() {
    Task { @MainActor [weak self] in
      guard let self else { return }

      guard let feedManager = self.knockClient.feedManager else {
        print("feedManager not inititalized \(self.knockClient)")
        return
      }

      // No artist means a recycled cell between configurations. Fetching here
      // would drop every artist's updates onto it.
      guard let requestedArtistID = self.artist?.id else { return }

      var options = Knock.FeedClientOptions(
        page_size: 25,
        status: .all,
        source: "project-updates",
        archived: .exclude
      )

      options.trigger_data = [
        "artistId": AnyCodable(requestedArtistID.uuidString.lowercased()),
      ]

      do {
        let feed = try await feedManager.getUserFeedContent(options: options)

        // The cell can be reconfigured onto another artist while this request
        // is in flight. Drop a response that no longer matches rather than
        // attaching one artist's updates to another.
        guard self.artist?.id == requestedArtistID else { return }

        // A refresh fetches only the FIRST page, and this used to assign it
        // straight over feedItems. Every Knock message and every return to
        // the foreground therefore threw away the older pages the reader had
        // scrolled to — the rows vanished from under them mid-read.
        //
        // The feed is newest-first, so a refresh that still contains entries
        // we hold overlaps the head of the list: splice the fresh page on and
        // keep the rest, and keep the cursor, which already points past the
        // accumulated tail. No overlap means the feed moved more than a page
        // since the last load; there is no way to bridge that gap from here,
        // so restart pagination the way this always did.
        let fresh = feed.entries
        let freshIDs = Set(fresh.map(\.id))
        let overlapsWhatWeHold = self.feedItems.contains { freshIDs.contains($0.id) }

        if overlapsWhatWeHold {
          self.feedItems = fresh + self.feedItems.filter { !freshIDs.contains($0.id) }
        } else {
          self.feedItems = fresh
          // pageInfo.after is nil when this page is the last one.
          self.feedAfterCursor = feed.pageInfo.after
        }
        self.feedPageLoadFailed = false

        // A list with nothing renderable draws no row whose onAppear could
        // request the next page — the row-driven pager would never start.
        // Kick it directly; it chains through payload-free pages itself
        // until renderable content (or the end of the feed) arrives.
        // `allSatisfy` stops at the first entry that renders, so a healthy
        // feed pays one payload decode here, not one per entry.
        if self.feedAfterCursor != nil,
           self.feedItems.allSatisfy({ $0.payload == nil })
        {
          self.loadNextFeedPage()
        }
      } catch {
        print(error.localizedDescription)
      }
    }
  }

  /// Fetches the next What's New page when `item` is near the end of what
  /// the list actually RENDERS. Called from the rows' `onAppear`, so
  /// scrolling to the bottom pulls older entries until Knock reports no
  /// more (`pageInfo.after == nil`) — the previous flat `page_size: 100`
  /// fetch made item 101 unreachable.
  func loadMoreFeedIfNeeded(currentItem: Knock.FeedItem) {
    // Match against the payload-bearing tail, not feedItems.suffix: only
    // payload-bearing entries create a row, so a trailing run of
    // payload-less entries can never fire onAppear — the last RENDERED row
    // must be able to trigger the fetch. Starting a couple of rows early
    // also hides the load behind the scroll. Walk from the end because
    // `payload` decodes JSON on every access — this normally costs three
    // decodes, where filtering the whole list would decode every entry.
    var renderedTailIDs: [String] = []
    for item in feedItems.reversed() where item.payload != nil {
      renderedTailIDs.append(item.id)
      if renderedTailIDs.count == 3 { break }
    }
    guard renderedTailIDs.contains(currentItem.id) else { return }
    loadNextFeedPage()
  }

  /// Retries the page that failed, from the retry row the list renders.
  func retryFeedPage() {
    feedPageLoadFailed = false
    loadNextFeedPage()
  }

  private func loadNextFeedPage() {
    guard let cursor = feedAfterCursor, !isLoadingMoreFeed else { return }

    isLoadingMoreFeed = true
    feedPageLoadFailed = false
    let generation = feedGeneration
    Task { @MainActor [weak self] in
      guard let self else { return }

      var after = cursor
      // Loops only while fetched pages contain nothing renderable: such a
      // page adds no row whose onAppear could request the next one, so the
      // scroll would stall with content still unreached.
      while true {
        guard let feedManager = self.knockClient.feedManager,
              let requestedArtistID = self.artist?.id
        else { break }

        var options = Knock.FeedClientOptions(
          after: after,
          page_size: 25,
          status: .all,
          source: "project-updates",
          archived: .exclude
        )
        options.trigger_data = [
          "artistId": AnyCodable(requestedArtistID.uuidString.lowercased()),
        ]

        // A page fetch that fails is not a dead end for the reader unless we
        // make it one: the tail row that asked for this page is still
        // onscreen and will not fire `onAppear` again. Ride out the transient
        // blip here — two more tries, backing off — and only then surface a
        // retry row.
        var page: (entries: [Knock.FeedItem], after: String?)?
        for attempt in 0 ... 2 {
          if attempt > 0 {
            try? await Task.sleep(nanoseconds: UInt64(attempt) * 750_000_000)
            guard generation == self.feedGeneration else { break }
          }

          do {
            let feed = try await feedManager.getUserFeedContent(options: options)
            page = (feed.entries, feed.pageInfo.after)
            break
          } catch {
            print(error.localizedDescription)
          }
        }

        guard let page else {
          // Out of attempts. Publish it so the list can offer the reader a
          // way back in; the cursor is untouched, so the retry resumes here.
          if generation == self.feedGeneration {
            self.feedPageLoadFailed = true
          }
          break
        }

        // An artist change bumped the generation, or a refetch replaced
        // the list (and its cursor) while this page was in flight —
        // appending would splice one list's tail onto another's head.
        guard generation == self.feedGeneration,
              self.feedAfterCursor == after
        else { break }
        self.feedItems.append(contentsOf: page.entries)
        self.feedAfterCursor = page.after

        if let next = page.after,
           page.entries.allSatisfy({ $0.payload == nil })
        {
          after = next
          continue
        }
        break
      }

      // Only release a latch this load still owns — after an artist change,
      // reset() already released it for the new artist's own loads.
      if generation == self.feedGeneration {
        self.isLoadingMoreFeed = false
      }
    }
  }

  public func feedLastUpdated() -> Date? {
    feedItems.first?.inserted_at
  }

  // Alternative version of the read status funcs that
  // use knock to track read state of feeds for the user.
  // Disabling in favor of using CoreData to maintain the
  // read state locally (which allows us to hard code the
  // knock user id). See WhatsNewView.swift and WhatsNewButton.swift
  /*
   func markFeedAsSeen() async {
     guard let feedManager = knockClient.feedManager else {
       print("feedManager not inititalized \(knockClient)")
       return
     }

     guard let artistID = artist?.id else {
       print("artist is nil. not marking feed as seen")
       return
     }

     var options = Knock.FeedClientOptions(
       page_size: 100,
       status: .all,
       source: "project-updates",
       archived: .exclude
     )

     options.trigger_data = ["artistId": AnyCodable(artistID.uuidString.lowercased())]

     return await withCheckedContinuation { continuation in
       feedManager.makeBulkStatusUpdate(type: .seen, options: options) { result in
         switch result {
         case .success:
           print("Feed marked as seen")
           continuation.resume()

         case .failure(let error):
           print(error.localizedDescription)
           continuation.resume()
         }
       }
     }
   }
   public var feedHasUpdates: Bool {
     feedItems.first(where: { isWithinLast24Hours($0.inserted_at) }) != nil
   }

   public var feedHasUnreadUpdates: Bool {
     feedItems.first(where: { isWithinLast24Hours($0.inserted_at) && $0.seen_at == nil }) != nil
   }
   */
}
