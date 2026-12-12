import AppCore
import Combine
import Foundation
import FullScreenSwipeNavigationController
import Gallery
import Listen
import Models
import Navigation
import SwiftUI
import URLRouting

public class Routing: ObservableObject {
  public static let shared = Routing()

  private var pendingDeepLink: (url: URL, refresh: Bool)?

  /// Opens an artist profile. Set by DiscoverView, which owns the profile
  /// screen; the profile lives in the app target, which this module cannot
  /// import. Nil until Discover has appeared.
  /// A link that resolved before Discover appeared waits here and opens as
  /// soon as the handler is set.
  @MainActor public var openArtistProfile: ((Artist) -> Void)? {
    didSet {
      guard let openArtistProfile, let artist = pendingArtistProfile else { return }
      pendingArtistProfile = nil
      openArtistProfile(artist)
    }
  }

  @MainActor private var pendingArtistProfile: Artist?
  private var cancelBag: Set<AnyCancellable> = []

  private init() {
    // A deep link can arrive before app data has loaded (cold launch from a
    // push or universal link). Hold it and replay once the data is in.
    Task { @MainActor in
      AppDataManager.shared.$status
        .sink { [weak self] status in
          guard case .loaded = status else { return }
          Task { @MainActor in
            self?.replayPendingDeepLink()
          }
        }
        .store(in: &self.cancelBag)
    }
  }

  @MainActor
  public func replayPendingDeepLink() {
    guard let pending = pendingDeepLink else { return }
    pendingDeepLink = nil
    // Data finished loading. If the feed is genuinely empty the route cannot
    // resolve; consume the link instead of re-queuing it forever. Replay with
    // the refresh intent the link originally carried.
    handleDeepLink(url: pending.url, animated: false, refresh: pending.refresh, deferWhenNotLoaded: false)
  }

  public enum AppRoute: Equatable {
    case home
    case artist(artistSlug: String)
    case song(artistSlug: String, songSlug: String)
    case post(artistSlug: String, songSlug: String, postID: String)
    case track(artistSlug: String, songSlug: String, trackID: String)
  }

  public let appRouter = OneOf {
    // GET https://getmx.app
    Route(.case(AppRoute.home)) {}

    // GET https://getmx.app/<artist>
    Route(.case(AppRoute.artist(artistSlug:))) {
      Path { Rest().map(.string) }
    }

    // GET https://getmx.app/<artist>/<song>
    Route(.case(AppRoute.song(artistSlug:songSlug:))) {
      Path { Rest().map(.string); Rest().map(.string) }
    }

    // GET https://getmx.app/<artist>/<song>/posts/{id}
    Route(.case(AppRoute.post(artistSlug:songSlug:postID:))) {
      Path { Rest().map(.string); Rest().map(.string); "posts"; Rest().map(.string) }
    }

    // GET https://getmx.app/<artist>/<song>/tracks/{id}
    Route(.case(AppRoute.track(artistSlug:songSlug:trackID:))) {
      Path { Rest().map(.string); Rest().map(.string); "tracks"; Rest().map(.string) }
    }
  }

  private func getRootNavigationController() -> FullScreenSwipeNavigationController? {
    guard let scene = UIApplication.shared.connectedScenes.first,
          let sceneDelegate = scene as? UIWindowScene,
          let window = sceneDelegate.windows.first(where: { $0.rootViewController is FullScreenSwipeNavigationController }),
          let rootvc = window.rootViewController as? FullScreenSwipeNavigationController
    else { return nil }
    return rootvc
  }

  /// Public because sign-out must call it: a pushed Listen or Gallery
  /// retains its Song and posts by value, so without a pop the previous
  /// account's content stays on screen above the login view.
  public func popToRoot() {
    if let rootvc = getRootNavigationController() {
      rootvc.popToRootViewController(animated: false)
    }
  }

  private func pushViewController(_ viewController: UIViewController, animated: Bool) {
    if let rootvc = getRootNavigationController() {
      rootvc.pushViewController(viewController, animated: animated)
    }
  }

  private func createHostingController<Content: View>(_ view: Content) -> UIViewController {
    // Deep-linked destinations here are full-bleed media (Listen, Gallery), so
    // route them through the edge-to-edge host — `.ignoresSafeArea()` alone
    // leaves a white status-bar strip on the iOS 26 SDK.
    let vc = EdgeToEdgeHostingController(
      rootView: view.ignoresSafeArea()
    )

    return vc
  }

  private func pushView<Content: View>(content: Content, animated: Bool) {
    self.pushViewController(
      self.createHostingController(content),
      animated: animated
    )
  }

  @MainActor
  public func handleDeepLink(url: URL, animated: Bool = true, refresh: Bool = false, deferWhenNotLoaded: Bool = true) {
    print("AppRouter handleDeepLink: \(url.absoluteString)")
    guard let route = try? appRouter.match(url: url) else {
      return
    }

    // Data not loaded yet: the slug lookups below would all miss. Hold the
    // link; the status subscription replays it when the data arrives. Only
    // queue while a load is actually pending — a feed that already loaded
    // empty has spent its .loaded event, so queuing would strand the link.
    // The replay path passes deferWhenNotLoaded: false for the same reason.
    // Exception: a loaded-empty feed with refresh requested falls through,
    // because the route tasks below refresh before resolving the slugs.
    if case .home = route {} else if AppDataManager.shared.artists.isEmpty {
      var isLoaded = false
      if case .loaded = AppDataManager.shared.status { isLoaded = true }

      if !(isLoaded && refresh) {
        if deferWhenNotLoaded, !isLoaded {
          pendingDeepLink = (url: url, refresh: refresh)
        }
        return
      }
    }

    switch route {
    case .home:
      print("AppRouter home")
      return

    case let .artist(artistSlug):
      print("AppRouter artistSlug: \(artistSlug)")

      Task { @MainActor in
        self.popToRoot()

        // The profile fetches the full artist itself, so this only has to
        // name one. An artist the app has not loaded is looked up by slug;
        // no full refresh is needed.
        let loaded = AppDataManager.shared.artists.first(where: { $0.slug == artistSlug })
        let artist: Artist?
        if let loaded {
          artist = loaded
        } else {
          artist = await AppDataManager.shared.artistRepository.getArtist(
            slug: artistSlug, withSong: nil, limit: nil
          )
        }

        guard let artist else { return }
        if let openArtistProfile = self.openArtistProfile {
          openArtistProfile(artist)
        } else {
          // Discover has not appeared yet, e.g. the sign-in screen is still
          // up. Hold the destination; setting the handler replays it.
          self.pendingArtistProfile = artist
        }
      }
      return

    case let .song(artistSlug, songSlug):
      print("AppRouter artistSlug: \(artistSlug) songSlug: \(songSlug)")

      Task { @MainActor in
        if refresh { await AppDataManager.shared.refresh(force: true) }

        // Loaded artists first, then the network: a shared link can name
        // any artist, not only the first page.
        guard let link = await AppDataManager.shared.resolve(artistSlug: artistSlug, songSlug: songSlug) else {
          return
        }
        let (artist, song) = link
        AppDataManager.shared.currentArtist = artist
        AppDataManager.shared.currentSong = song

        self.popToRoot()
        // The overlay is the paywall. Every in-app push applies it; a
        // universal link or push tap must not open a paid song without it.
        self.pushView(content:
          Listen(
            artist: artist,
            song: song
          ).purchaseOverlay(song: song),
          animated: animated)
      }

    case let .post(artistSlug, songSlug, postID):
      print("AppRouter artistSlug: \(artistSlug) songSlug: \(songSlug) postID: \(postID)")

      Task { @MainActor in
        if refresh { await AppDataManager.shared.refresh(force: true) }

        let postID = UUID(uuidString: postID)

        // Loaded artists first, then the network: a shared post can belong
        // to any artist. Assigns only when both slugs resolve; writing nil on
        // a miss blanks the view the user is looking at, for a link that
        // cannot open anyway.
        guard let link = await AppDataManager.shared.resolve(artistSlug: artistSlug, songSlug: songSlug) else {
          return
        }
        let (artist, resolved) = link
        AppDataManager.shared.currentArtist = artist
        AppDataManager.shared.currentSong = resolved
        var song = resolved

        // A What's New entry names the post that has just been published, which
        // is exactly the post the cached data does not have yet — the gallery
        // would open on the artist's first post instead of the tapped one.
        //
        // Refresh this one song, never the whole app. `refresh()` republishes
        // `.loaded`, which rebuilds the Discover snapshot and re-inserts its
        // load-more placeholder; a user returning from the gallery can land on
        // that placeholder and sit on a skeleton that nothing fills in.
        if let postID, !song.posts.contains(where: { $0.id == postID }) {
          // nil is a failed OR torn-down refresh — a sign-out during this
          // await cancels it. Pushing anyway would open a gallery without
          // the tapped post, or resurface the signed-out account's content
          // above the login view. Abort the route instead.
          guard let fresh = await AppDataManager.shared.refresh(songID: song.id) else {
            return
          }
          AppDataManager.shared.currentSong = fresh
          song = fresh
        }

        self.popToRoot()
        // Same paywall rule as the .song route: a paid song's gallery must
        // not open bare from a link.
        self.pushView(content:
          GalleryView(posts: song.posts, currentPostID: postID)
            .purchaseOverlay(song: song),
          animated: animated)
      }

    case let .track(artistSlug, songSlug, trackID):
      print("AppRouter artistSlug: \(artistSlug) songSlug: \(songSlug) trackID: \(trackID)")

      Task { @MainActor in
        if refresh { await AppDataManager.shared.refresh(force: true) }

        guard let link = await AppDataManager.shared.resolve(artistSlug: artistSlug, songSlug: songSlug) else {
          return
        }
        let (artist, song) = link
        AppDataManager.shared.currentArtist = artist
        AppDataManager.shared.currentSong = song

        self.popToRoot()
        // Same paywall rule as the .song route.
        self.pushView(content:
          Listen(
            artist: artist,
            song: song,
            currentTrackID: UUID(uuidString: trackID)
          ).purchaseOverlay(song: song),
          animated: animated)
      }

      return
    }
  }
}
