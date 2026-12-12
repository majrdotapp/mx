import AppCore
import Models
import StoreKit
import SwiftUI
import GraphQLClient

@main
struct SongPreviewClipApp: App {
  @StateObject private var viewModel: SongPreviewViewModel

  init() {
    // Bound the image caches before the first view can trigger a load. The
    // App Clip is its own process, so the main app's configuration does not
    // apply here.
    ImageCacheConfiguration.configure()

    _viewModel = StateObject(
      wrappedValue: SongPreviewViewModel(
        artistRepository: ArtistService(graphQLClient: GraphQLClient.shared),
        songRepository: SongService(graphQLClient: GraphQLClient.shared),
        playerCache: VideoPlayerCache.shared
      )
    )
  }

  func parseSlugsFromURL(_ url: URL) -> (String?, String?) {
    guard let artistSlug = url.pathComponents[safe: 1] else {
      return (nil, nil)
    }

    let songSlug = url.pathComponents[safe: 2]

    return (artistSlug, songSlug)
  }

  func handleUserActivity(_ userActivity: NSUserActivity) {
    guard
      let incomingURL = userActivity.webpageURL
    else { return }

    let (artistSlug, songSlug) = parseSlugsFromURL(incomingURL)

    Task {
      await viewModel.fetch(artistSlug: artistSlug, songSlug: songSlug)
    }
  }

  var body: some Scene {
    WindowGroup {
      PagingScrollView {
        Page { ListenView() }
          .appStoreOverlay(isPresented: $viewModel.isShowingSKOverlay) {
            SKOverlay.AppConfiguration(appIdentifier: "1634121602", position: .bottom)
          }

        if let posts = viewModel.song?.posts {
          ForEach(posts) { post in
            Page { PostView(post: post) }
          }
        }
      }
      .ignoresSafeArea()
      .background(Color.black)
      .environmentObject(viewModel)
      .onContinueUserActivity(NSUserActivityTypeBrowsingWeb, perform: handleUserActivity)
      .task {
        // A clip launched without an invocation URL (App Store card,
        // TestFlight, local run) never calls handleUserActivity, so nothing
        // ever cleared isLoading — an infinite spinner. Give the activity a
        // moment to arrive, then fall through to the store overlay, which
        // is the clip's job either way.
        try? await Task.sleep(nanoseconds: 2_000_000_000)
        if !viewModel.didStartFetch {
          viewModel.isLoading = false
          viewModel.isShowingSKOverlay = true
        }
      }
    }
  }
}
