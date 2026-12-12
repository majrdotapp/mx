import Analytics
import AppCore
import FullScreenSwipeNavigationController
import Haptics
import Listen
import MediaPlayers
import Models
import Navigation
import Routing
import SwiftUI
import UIKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  var startTime: DispatchTime = .now()

  private func addNowPlayingView(to navigationController: FullScreenSwipeNavigationController) {
    let vc = UIHostingController(rootView: NowPlayingButton(onTap: { artist, song in
      print("NowPlayingButton onTap")
      AppDataManager.shared.currentArtist = artist
      AppDataManager.shared.currentSong = song

      navigationController.popToRootViewController(animated: false)
      navigationController.pushViewController(
        EdgeToEdgeHostingController(rootView:
          Listen(
            artist: artist,
            song: song
          )
          .purchaseOverlay(song: song)),
        animated: false
      )
    }))

    let container = NowPlayingContainer()
    container.translatesAutoresizingMaskIntoConstraints = false
    navigationController.view.addSubview(container)

    vc.view.backgroundColor = .clear
    vc.view.frame = container.bounds
    vc.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    container.addSubview(vc.view)

    // Pinned to the safe area rather than a fixed y, so the button rides with
    // the header row on every device (see NowPlayingButton.size). Discover's
    // header reserves the slot with nowPlayingClearance().
    let safeArea = navigationController.view.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      container.widthAnchor.constraint(equalToConstant: NowPlayingButton.size),
      container.heightAnchor.constraint(equalToConstant: NowPlayingButton.size),
      container.topAnchor.constraint(equalTo: safeArea.topAnchor, constant: NowPlayingButton.top),
      container.trailingAnchor.constraint(equalTo: safeArea.trailingAnchor, constant: -NowPlayingButton.trailing)
    ])
  }

  private func createNavigationController(rootViewController: UIViewController)
    -> FullScreenSwipeNavigationController
  {
    let navigationController = FullScreenSwipeNavigationController(rootViewController: rootViewController)

    let appearance = UINavigationBarAppearance()
    appearance.configureWithTransparentBackground()
    appearance.titleTextAttributes = [
      .font: UIFont.systemFont(ofSize: 20, weight: .bold),
      .foregroundColor: UIColor.label
    ]

    let image = UIImage(named: "BackButton")!

    appearance.setBackIndicatorImage(image, transitionMaskImage: image)

    navigationController.navigationBar.compactAppearance = appearance
    navigationController.navigationBar.scrollEdgeAppearance = appearance
    navigationController.navigationBar.standardAppearance = appearance
    navigationController.navigationBar.isTranslucent = true

    navigationController.navigationBar.tintColor = .white

    return navigationController
  }

  private func handleScenePhaseChange(newPhase: ScenePhase) {
    print("handleScenePhaseChange: \(newPhase)")
    if newPhase == .active {
      print("Active")
      Haptics.shared.startEngine()
    } else if newPhase == .inactive {
      print("Inactive")
      // Not a session end. Resign-active also fires for the notification
      // shade, the app switcher, permission dialogs, and the Apple Pay sheet
      // — the user never left the app. The session ends at didEnterBackground.
    } else if newPhase == .background {
      print("Background")
      let endTime = DispatchTime.now()
      let nanoTime = endTime.uptimeNanoseconds - startTime.uptimeNanoseconds
      let timeInSeconds = Int((Double(nanoTime) / 1_000_000_000).rounded())
      print("Session ended after \(timeInSeconds) seconds")
      // Seconds as a number, not the "42s" string Mixpanel got — PostHog can
      // average a number.
      Analytics.capture(.sessionEnded, ["duration_seconds": timeInSeconds])
    }
  }

  func scene(
    _ scene: UIScene, willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    // Use this method to optionally configure and attach the UIWindow `window` to the provided UIWindowScene `scene`.
    // If using a storyboard, the `window` property will automatically be initialized and attached to the scene.
    // This delegate does not imply the connecting scene or session are new (see `application:configurationForConnectingSceneSession` instead).
    //  guard let _ = (scene as? UIWindowScene) else { return }

    guard let windowScene = scene as? UIWindowScene else { return }

    let window = UIWindow(windowScene: windowScene)
    self.window = window

    let navigationController = createNavigationController(
      rootViewController: UIHostingController(rootView: RootView())
    )

    // add now playing overlay
    addNowPlayingView(to: navigationController)

    window.rootViewController = navigationController
    window.makeKeyAndVisible()

    // Universial link Open
    if let userActivity = connectionOptions.userActivities.first,
       userActivity.activityType == NSUserActivityTypeBrowsingWeb,
       let urlinfo = userActivity.webpageURL
    {
      Routing.shared.handleDeepLink(url: urlinfo, animated: false, refresh: true)
    }
  }

  func sceneDidDisconnect(_ scene: UIScene) {
    // Called as the scene is being released by the system.
    // This occurs shortly after the scene enters the background, or when its session is discarded.
    // Release any resources associated with this scene that can be re-created the next time the scene connects.
    // The scene may re-connect later, as its session was not necessarily discarded (see `application:didDiscardSceneSessions` instead).
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    // Called when the scene has moved from an inactive state to an active state.
    // Use this method to restart any tasks that were paused (or not yet started) when the scene was inactive.

    handleScenePhaseChange(newPhase: .active)
  }

  func sceneWillResignActive(_ scene: UIScene) {
    // Called when the scene will move from an active state to an inactive state.
    // This may occur due to temporary interruptions (ex. an incoming phone call).

    handleScenePhaseChange(newPhase: .inactive)
  }

  func sceneWillEnterForeground(_ scene: UIScene) {
    // The session clock runs foreground-to-background, matching where
    // session_ended fires. Starting it in didBecomeActive would restart it
    // after every shade pull or permission dialog and shortchange the
    // duration. This also runs on cold launch, before first activation.
    startTime = DispatchTime.now()
  }

  func sceneDidEnterBackground(_ scene: UIScene) {
    // Called as the scene transitions from the foreground to the background.
    // Use this method to save data, release shared resources, and store enough scene-specific state information
    // to restore the scene back to its current state.
    handleScenePhaseChange(newPhase: .background)
  }

  // Universial link Open when app is onPause
  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    if userActivity.activityType == NSUserActivityTypeBrowsingWeb,
       let urlinfo = userActivity.webpageURL
    {
      Routing.shared.handleDeepLink(url: urlinfo, animated: false, refresh: true)
    }
  }
}

// Hosts the now-playing button. While idle the button is invisible and
// disabled, but its hosting view still claims every touch in its bounds —
// and with nothing playing, Discover's search field runs back under it.
// Hit-test only while audio plays, so idle taps reach the view underneath.
private final class NowPlayingContainer: UIView {
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard AudioManager.shared.isMainAudioPlaying else { return nil }
    return super.hitTest(point, with: event)
  }
}
