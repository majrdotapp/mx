import Analytics
import AppCore
import Discover
import Helpers
import Listen
import Models
import Navigation
import Routing
import Search
import SwiftUI

/// The app's home: a random mix of posts from every artist, one per screen.
///
/// Each post has a page on either side:
///
///     [ artist profile ] <- swipe right --  [ post ]  -- swipe left -> [ Listen ]
///
/// Data flow: `DiscoverFeedViewModel` (pages of `discoverPosts`) →
/// `DiscoverViewController` (cells) → `displayedPost` here → the two staged
/// pages on the root `FullScreenSwipeNavigationController`. The feed's posts
/// carry a lean song, so Listen is staged once the full song arrives; until
/// then a swipe left does nothing and the Listen button winds its hub.
struct DiscoverView: View {
  @Environment(\.safeAreaInsets) private var safeAreaInsets
  @ObservedObject var appData: AppDataManager = .shared
  @ObservedObject var feed: DiscoverFeedViewModel = .shared

  @State private var displayedPost: FeedPost?
  @State var isShowingSearchResults = false
  @State private var searchText: String = ""
  @State private var isSearchFetching = false
  // The in-flight fetch of a search result beyond the loaded artists. Held so
  // a newer selection, closing search, or leaving the screen can cancel it —
  // an orphaned lookup's late response must not push a view.
  @State private var offPageLookup: Task<Void, Never>?

  var body: some View {
    ZStack(alignment: .top) {
      // The feed stays mounted under search, so closing search returns to
      // the same post instead of a rebuilt feed at the top.
      feedView

      if isShowingSearchResults {
        Color.black.ignoresSafeArea()

        SearchView(
          searchText: $searchText,
          isFetching: $isSearchFetching,
          onClose: {
            offPageLookup?.cancel()
            UIApplication.shared.endEditing()
            withAnimation {
              isShowingSearchResults = false
            }
          },
          onSelect: { artistID, songID in
            openSearchResult(artistID: artistID, songID: songID)
          }
        )
        .highPriorityGesture(DragGesture()) // prevent swiping into listen view when searching
        .padding(.top, safeAreaInsets.top + 50)
        .transition(.move(edge: .bottom))
      }

      header
    }
    .task { await feed.loadIfNeeded() }
    .onAppear {
      Routing.shared.openArtistProfile = { artist in
        openArtist(artist)
      }
      stage(displayedPost)
    }
    .onChange(of: displayedPost) { post in
      stage(post)
    }
    // Search covers the feed: nothing may be swiped open behind it.
    .onChange(of: isShowingSearchResults) { _ in
      stage(displayedPost)
    }
    // On the WHOLE view, not the search branch: SearchView calls onClose
    // before onSelect, so search dismissal removes that branch while the
    // just-started lookup is resolving — cancelling there would kill every
    // off-page selection. Only leaving Discover itself (including the
    // sign-out root swap) may orphan the lookup.
    .onDisappear { offPageLookup?.cancel() }
  }

  // MARK: - Feed

  @ViewBuilder
  private var feedView: some View {
    ZStack {
      DiscoverViewControllerRepresented(
        feed: feed,
        displayedPost: $displayedPost,
        isPaused: isShowingSearchResults,
        onOpenSong: { post in await openSong(post) },
        onOpenArtist: { post in
          Analytics.capture(.feedOpenArtist, [
            "artist_id": post.artist.id.uuidString,
            "post_id": post.id.uuidString,
            "method": "tap",
          ])
          openArtist(post.artist)
        }
      )
      .ignoresSafeArea()

      if feed.posts.isEmpty {
        emptyState
      }
    }
  }

  /// A still hub and one plain line, or a winding hub while the first page
  /// loads.
  private var emptyState: some View {
    VStack(spacing: 18) {
      HubView(period: feed.status == .failed ? nil : Tape.windPeriod)
        .frame(width: 44, height: 44)
        .opacity(0.7)

      if feed.status == .failed {
        Text("Couldn't load the mix.")
          .font(.system(size: 15))
          .foregroundColor(Color(hex: 0xA0A0A8))
        Button {
          Task { await feed.loadIfNeeded() }
        } label: {
          Text("Try again")
            .font(.system(size: 17, weight: .semibold))
            .foregroundColor(.black)
            .padding(.horizontal, 28)
            .frame(height: 52)
            .background(Capsule().fill(Color.mxAccent))
        }
        .buttonStyle(.plain)
      } else if feed.status == .loaded {
        Text("Nothing in the mix yet.")
          .font(.system(size: 15))
          .foregroundColor(Color(hex: 0xA0A0A8))
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Color.black)
    .ignoresSafeArea()
    .accessibilityElement(children: .contain)
    .accessibilityLabel(feed.status == .failed ? "Couldn't load the mix" : "Loading the mix")
  }

  private var header: some View {
    HStack(alignment: .center, spacing: 10) {
      if isShowingSearchResults {
        Button(action: {
          // Same rule as SearchView.onClose: dismissing search orphans any
          // off-page lookup — its late response must not push a view.
          offPageLookup?.cancel()
          withAnimation {
            isShowingSearchResults = false
            searchText = ""
            UIApplication.shared.endEditing()
          }
        }) {
          Image("BackButton")
            .padding(6)
            .glassIconBackground()
            .frame(width: 32, height: 32)
        }.transition(.move(edge: .leading))
      } else {
        MMenu()
          .frame(width: 32, height: 32)
      }

      SearchBar(
        searchText: $searchText,
        isFetching: $isSearchFetching,
        // The text field takes the touch, so the tap gesture below only
        // covers the magnifying glass. Focus opens the results view.
        onBeginEditing: {
          withAnimation {
            isShowingSearchResults = true
          }
        }
      )
      .onTapGesture {
        withAnimation {
          isShowingSearchResults = true
        }
      }
      .highPriorityGesture(DragGesture()) // prevent swiping on search bar itself
    }
    .frame(height: 50)
    // The floating now-playing button sits at this row's trailing end
    // while audio plays; the search field gives way instead of running
    // under it.
    .nowPlayingClearance()
    .padding(.horizontal, 20)
    .padding(.top, safeAreaInsets.top)
  }

  // MARK: - Staging

  /// Puts the visible post's two pages on either side of the feed, so a swipe
  /// never waits. The profile stages at once: it loads its own data when it
  /// opens. Listen needs the full song, so it stages when that arrives, and
  /// only if the same post is still on screen.
  private func stage(_ post: FeedPost?) {
    clearNextView()
    clearLeadingView()

    guard let post, !isShowingSearchResults else { return }

    setLeadingView(view: ArtistProfileView(artist: post.artist).onFirstAppear {
      // A staged page appears only when the swipe pushes it.
      Analytics.capture(.feedOpenArtist, [
        "artist_id": post.artist.id.uuidString,
        "post_id": post.id.uuidString,
        "method": "swipe",
      ])
    })

    if let song = feed.cachedSong(for: post) {
      appData.adopt(song: song)
      setNextView(view: stagedListen(post: post, song: song), fullBleed: true)
      return
    }

    Task { @MainActor in
      // Recheck after the await: search may have opened meanwhile, and
      // nothing may be swiped open behind it.
      guard let song = await feed.fullSong(for: post),
            displayedPost?.id == post.id,
            !isShowingSearchResults
      else { return }
      appData.adopt(song: song)
      setNextView(view: stagedListen(post: post, song: song), fullBleed: true)
    }
  }

  /// Listen as staged for the left swipe. It fires feed_open_song the first
  /// time the swipe shows it, so the funnel counts swipes as well as taps.
  private func stagedListen(post: FeedPost, song: Song) -> some View {
    listen(post: post, song: song, autoplay: false).onFirstAppear {
      Analytics.capture(.feedOpenSong, Self.openSongProperties(post: post, song: song, method: "swipe"))
    }
  }

  /// One shape for feed_open_song, whichever way the fan opened the song.
  /// The tag is the card's, so a funnel can split by owned / locked / extras / none.
  static func openSongProperties(post: FeedPost, song: Song, method: String) -> [String: Any] {
    [
      "post_id": post.id.uuidString,
      "song_id": song.id.uuidString,
      "artist_id": post.artist.id.uuidString,
      "tag": FeedLabels.tag(for: post).name,
      "method": method,
    ]
  }

  private func listen(post: FeedPost, song: Song, autoplay: Bool) -> some View {
    // The overlay is the paywall. A paid song behind a free post still gets
    // it, and must not autoplay underneath it.
    Listen(
      artist: post.artist,
      song: song,
      autoplay: autoplay && !song.requiresPurchase
    )
    .purchaseOverlay(song: song)
  }

  // MARK: - Opening

  /// The Listen button and the SONG tab. Waits for the full song, then pushes
  /// Listen and starts it.
  private func openSong(_ post: FeedPost) async {
    guard let song = await feed.fullSong(for: post) else { return }

    // The fan may have moved on while the song loaded: scrolled to another
    // post, opened search, or opened a page. A late push would land on top
    // of whatever they chose instead.
    guard displayedPost?.id == post.id,
          !isShowingSearchResults,
          rootVC?.viewControllers.count == 1
    else { return }

    appData.adopt(song: song)
    Analytics.capture(.feedOpenSong, Self.openSongProperties(post: post, song: song, method: "tap"))
    appData.selectSong(song: song)
    clearNextView()
    push(view: listen(post: post, song: song, autoplay: true), fullBleed: true)
  }

  private func openArtist(_ artist: Artist) {
    clearLeadingView()
    pushFromLeading(view: ArtistProfileView(artist: artist))
  }

  /// An artist result opens the profile. A song result opens Listen, as
  /// before.
  private func openSearchResult(artistID: UUID, songID: UUID?) {
    // A newer selection supersedes any off-page lookup still in flight — its
    // late response must not navigate.
    offPageLookup?.cancel()

    if let artist = appData.artists.first(where: { $0.id == artistID }) {
      openResolved(artist: artist, songID: songID)
      return
    }

    // Search is server-side, so a result can name an artist the app has not
    // loaded. Fetch that one artist. On a failed fetch do nothing — no worse
    // than the silent miss this path used to be.
    offPageLookup = Task { @MainActor in
      guard let artist = await appData.artistRepository.getArtist(id: artistID),
            !Task.isCancelled
      else { return }
      appData.adopt(artist: artist)
      openResolved(artist: artist, songID: songID)
    }
  }

  private func openResolved(artist: Artist, songID: UUID?) {
    guard let songID else {
      openArtist(artist)
      return
    }

    guard let song = artist.songs.first(where: { $0.id == songID }) ?? artist.songs.first else {
      openArtist(artist)
      return
    }

    clearNextView()
    appData.currentArtist = artist
    appData.currentSong = song
    push(view: Listen(artist: artist, song: song).purchaseOverlay(song: song), fullBleed: true)
  }
}

extension DiscoverView: HasRootNavigationController {}

/// Runs `action` the first time the view appears, and never again: a page
/// that reappears after a deeper page pops is not a second open.
private struct FirstAppear: ViewModifier {
  let action: () -> Void
  @State private var didAppear = false

  func body(content: Content) -> some View {
    content.onAppear {
      guard !didAppear else { return }
      didAppear = true
      action()
    }
  }
}

private extension View {
  func onFirstAppear(_ action: @escaping () -> Void) -> some View {
    modifier(FirstAppear(action: action))
  }
}
