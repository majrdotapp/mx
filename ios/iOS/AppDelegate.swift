import Analytics
import AppCore
import Auth
import AVFoundation
import Combine
import Configuration
import Discover
import Foundation
import GraphQLClient
import Helpers
import IdentityAuth
import MediaPlayers
import Models
import Persistence
import Routing
import Sentry
import StripeApplePay
import UIKit
import UserNotifications

/// Build-time misconfiguration that survives to runtime. `Configuration`
/// returns "" for a missing Info.plist key rather than failing the build, so
/// these only surface once the app is running.
enum ConfigurationError: Error {
  /// IDENTITY_URL is absent, unparseable, or not an HTTP(S) URL. Nobody can
  /// sign in on this build.
  case identityURLUnusable(String)
}

@main
class AppDelegate: NSObject, UIApplicationDelegate {
  //  var window: UIWindow?

  let knockMessageIDKey = "knock_message_id"
  @Published var deviceToken: String?
  // Main-thread only (the sync sink hops to RunLoop.main). The token that
  // last synced successfully under the current sign-in, and whether a sync
  // is in flight — together they make the sync retry-on-failure and
  // once-on-success. The epoch ties a completion to the sign-in it ran
  // under: a sign-out bumps it, so a stale completion can neither mark the
  // next account's token as synced nor clobber its in-flight flag.
  var lastSyncedDeviceToken: String?
  var isSyncingDeviceToken = false
  var deviceTokenSyncEpoch = 0
  var cancellable: AnyCancellable?
  var analyticsIdentityCancellable: AnyCancellable?

  private func syncDeviceToken(token: String) async -> String? {
    let mutation = DeviceToken.sync(token: token)

    // Idempotent: safe to retry through transient failures so a brief outage
    // doesn't leave the device without push notifications for the session.
    guard let response = try? await GraphQLClient.shared.mutate(mutation, as: "SyncDeviceToken", retrying: true) else {
      return nil
    }

    return response.data.token
  }

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // One-time process setup. This used to live in RootView.init, which is a
    // SwiftUI view initializer: it ran once per RootView construction, and the
    // scene setup built RootView twice per cold launch — double SDK inits.

    // Auth interception used to live in AuthWrapperView.init — the same view
    // initializer bug class: every body re-evaluation appended another
    // registration to a list URLProtocol consults on every request, and the
    // first data fetch could race ahead of registration entirely. It belongs
    // here, before anything can fetch.
    AuthURLProtocol.authClient = AuthClient.shared
    URLProtocol.registerClass(AuthURLProtocol.self)

    // Geist Mono lives in the Helpers package, where UIAppFonts cannot reach it.
    BrandFont.register()

    // Bound the image caches before the first view can trigger a load.
    ImageCacheConfiguration.configure()

    do {
      try AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
      try AVAudioSession.sharedInstance().setActive(true)
    } catch {
      print(error.localizedDescription)
    }

    SentrySDK.start { options in
      options.dsn = Configuration.sentryDSN
      options.environment = Configuration.environment.rawValue
      options.enabled = Configuration.sentryDSN != nil
      options.debug = Configuration.sentryDSN == nil
      options.enableAppHangTracking = false
    }

    // A build without a usable IDENTITY_URL cannot sign anybody in, and says
    // so nowhere: AuthClient refuses each request, and the login flow calls
    // sendCode with `try?`. Report it here, after Sentry has started, because
    // this is release-wide breakage that nobody would otherwise see.
    if !AuthClient.shared.isConfigured {
      SentrySDK.capture(
        error: ConfigurationError.identityURLUnusable(Configuration.identityURL)
      )
    }

    Analytics.start()

    // Migrate standard UserDefaults to the shared App Group BEFORE the
    // auth-state sink below installs: subscribing synchronously emits the
    // current state, and on a signed-out launch that runs the teardown. If
    // migration ran after, it would copy the previous account's legacy
    // values from UserDefaults.standard straight back into the group suite
    // the teardown just cleared.
    Defaults.migrateUserDefaultsToAppGroups()

    // Bind per-user state to the auth session, not to the login screen.
    // This is the one place that sees every way the session can change: a fresh
    // sign-in, a session restored from the keychain at launch, a refresh, and
    // sign-out — including the forced sign-out AuthURLProtocol issues on an
    // unrecoverable auth failure, which never goes near the sign-out menu.
    analyticsIdentityCancellable = AuthClient.shared.$state
      .sink(
        receiveValue: { [weak self] authState in
          switch authState {
          case let .authenticated(session):
            Analytics.identify(userID: session.userID)
          case .nosession:
            self?.tearDownUserSession()
          case .loading, .error:
            // Neither means signed out. Tearing down here would drop the
            // user's state on a transient refresh failure.
            break
          }
        }
      )

    // Apple Pay for tracks and posts confirms through Stripe. The publishable
    // key is public by design and must match the mode (test/live) of the API
    // this build talks to, or intent confirmation is rejected.
    StripeAPI.defaultPublishableKey = Configuration.stripePublishableKey

    UNUserNotificationCenter.current().delegate = self
    // Deduplicate on SUCCESS, not on emission. Every ~hourly session refresh
    // publishes a new .authenticated value (AuthState is Equatable on the
    // Session), which would re-fire the sync with the same token — but those
    // re-emissions are also the only retry schedule for a sync whose ~six
    // attempts were exhausted during an outage. So: skip when this token has
    // already synced successfully, retry on the next emission when it has
    // not, and never run two syncs concurrently.
    cancellable = Publishers.CombineLatest(
      AuthClient.shared.$state,
      $deviceToken
    )
    .receive(on: RunLoop.main)
    .sink(
      receiveValue: { authState, deviceToken in
        guard case .authenticated = authState else {
          // The sync binds the token to the ACCOUNT, so the next sign-in
          // must sync again even when the APNs token itself is unchanged.
          // Bumping the epoch orphans any in-flight sync — its completion
          // must not mark the next account's token synced — and releasing
          // the in-flight flag lets that account start its own sync.
          self.lastSyncedDeviceToken = nil
          self.deviceTokenSyncEpoch += 1
          self.isSyncingDeviceToken = false
          print("Failed attempting to sync device token: Not authenticated")
          return
        }

        guard let token = deviceToken else {
          print("Failed attempting to sync device token: No device token available.")
          return
        }

        guard self.lastSyncedDeviceToken != token, !self.isSyncingDeviceToken else {
          return
        }
        self.isSyncingDeviceToken = true
        let epoch = self.deviceTokenSyncEpoch

        // Never log the token itself: the push token is a device credential
        // readable by anyone with the device attached to a Mac.
        print("Syncing device token")
        Task(priority: .background) {
          let synced = await self.syncDeviceToken(token: token)
          await MainActor.run {
            // A sign-out while this was in flight orphaned it: the flag was
            // already released for the next account, and this result (which
            // ran under the OLD account's auth) must not mark anything.
            guard epoch == self.deviceTokenSyncEpoch else { return }
            self.isSyncingDeviceToken = false
            if synced != nil {
              self.lastSyncedDeviceToken = token
            }
            // APNs can rotate the token while this sync was in flight; the
            // in-flight guard discarded that emission and Combine will not
            // re-emit on its own. Republishing the current value re-runs the
            // sink, which now syncs the replacement.
            if self.deviceToken != token {
              self.deviceToken = self.deviceToken
            }
          }
        }
      }
    )

    return true
  }

  /// Everything a signed-out device must not carry into the next session:
  /// the analytics and crash-report identities, cached GraphQL results,
  /// per-user defaults in the app-group suite, What's New read state, and the
  /// in-memory feed. Idempotent — `.nosession` is also the launch state of a
  /// signed-out device, where all of this is already empty.
  func tearDownUserSession() {
    Analytics.reset()
    SentrySDK.setUser(nil)
    GraphQLClient.clearCache()
    Defaults.remove(\.searchQueries)
    Defaults.remove(\.artistSongSelection)
    Defaults.remove(\.lastSeenEducation)
    PersistenceController.shared.deleteAllFeedLastSeen()
    Task { @MainActor in
      // Stop the signed-out account's audio and drop the lock-screen
      // controls — the setter's willSet pauses the player and removes the
      // remote transport controls and Now Playing info. This also disables
      // the process-wide NowPlayingButton (it tracks isPlaying).
      AudioManager.shared.mainAudioPlayer = nil
      // A pushed Listen or Gallery keeps the previous account's Song/posts
      // by value; the login view must not sit hidden underneath it.
      Routing.shared.popToRoot()
      AppDataManager.shared.clear()
      // The next account gets a new shuffle and its own entitlements.
      DiscoverFeedViewModel.shared.reset()
    }
  }

  func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    print("UserNotificationCenter: application didReceiveRemoteNotification")

    if let messageID = userInfo[knockMessageIDKey] {
      print("Message ID: \(messageID)")
    }

    completionHandler(UIBackgroundFetchResult.newData)
  }

  func application(
    _ application: UIApplication,
    configurationForConnecting connectingSceneSession: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let sceneConfig = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
    sceneConfig.delegateClass = SceneDelegate.self
    return sceneConfig
  }
}

extension AppDelegate: UNUserNotificationCenterDelegate {
  // handles a notification that arrived while the app was running in the foreground
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    print("UserNotificationCenter: application willPresent withCompletionHandler")
    let userInfo = notification.request.content.userInfo

    if let messageID = userInfo[knockMessageIDKey] {
      print("UserNotificationCenter Message ID: \(messageID)")
    }

    completionHandler([[.banner, .badge, .sound]])
  }

  // processes the user's response to a delivered notification
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    print("UserNotificationCenter: application didReceive withCompletionHandler")
    let userInfo = response.notification.request.content.userInfo

    if let messageID = userInfo[knockMessageIDKey] {
      print(
        "UserNotificationCenter: Message ID from userNotificationCenter didReceive: \(messageID)")
    }

    let artistSlug = userInfo[AnyHashable("artistSlug")] as? String
    let songSlug = userInfo[AnyHashable("songSlug")] as? String

    // Route through the deep-link handler so the tap actually navigates.
    // Writing Routing.currentRoute alone goes nowhere: nothing observes it.
    var destination: URL?
    if let artistSlug = artistSlug,
       let songSlug = songSlug
    {
      destination = URL(string: "https://getmx.app/\(artistSlug)/\(songSlug)")
    } else if let artistSlug = artistSlug {
      destination = URL(string: "https://getmx.app/\(artistSlug)")
    }

    if let destination {
      Task { @MainActor in
        // refresh: true — the push usually announces content newer than the
        // cached artist list, and a nonempty-but-stale list would otherwise
        // resolve the slugs to nothing.
        Routing.shared.handleDeepLink(url: destination, animated: false, refresh: true)
      }
    }

    completionHandler()
  }

  // called when app successfully registered with APNs
  func application(
    _ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    let token = deviceToken.map { String(format: "%02.2hhx", $0) }.joined()
    self.deviceToken = token
  }

  func application(
    _ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    // No token means no pushes for this install until registration succeeds
    // again — an empty body here made that failure invisible.
    SentrySDK.capture(error: error)
  }

  func application(_ application: UIApplication, handleEventsForBackgroundURLSession identifier: String, completionHandler: @escaping () -> Void) {
    UploadService.shared.savedCompletionHandler = completionHandler
  }
}
