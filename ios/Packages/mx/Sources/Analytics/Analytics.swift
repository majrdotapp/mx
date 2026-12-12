import Configuration
import PostHog

/// Every product event the app emits, and the only path to PostHog.
///
/// This replaced Mixpanel, which was imported into eight files and called
/// through raw string literals. One module owns the vendor SDK now, so the call
/// sites carry no analytics dependency and event names cannot drift.
///
/// **Off until you set a token.** `POSTHOG_PROJECT_TOKEN` is empty in every
/// configuration (`Configuration/Shared.xcconfig`). Without it, `start()` does
/// nothing and every later call returns immediately. To verify a new event, set
/// the token in `Configuration/Secrets.xcconfig`.
public enum Analytics {
  /// The events this app emits. `rawValue` is what PostHog stores.
  ///
  /// Names are `snake_case` per PostHog convention. They were Title Case under
  /// Mixpanel; the Dial project had ingested no events, so the rename cost
  /// nothing. Renaming one now breaks every insight built on it — add a case
  /// instead.
  public enum Event: String {
    case sessionEnded = "session_ended"
    case onboardingAbandoned = "onboarding_abandoned"
    case onboardingOTPVerifyFailed = "onboarding_otp_verify_failed"
    case onboardingFanProfileSkipped = "onboarding_fan_profile_skipped"
    case onboardingFanProfileCompleted = "onboarding_fan_profile_completed"
    case purchaseStarted = "purchase_started"
    case purchaseCancelled = "purchase_cancelled"
    case purchaseCompleted = "purchase_completed"
    case alternativeTrackSelected = "alternative_track_selected"
    case dialTurned = "dial_turned"
    case swipeHintShown = "swipe_hint_shown"
    // The Discover feed.
    case feedPostImpression = "feed_post_impression"
    case feedOpenSong = "feed_open_song"
    case feedOpenArtist = "feed_open_artist"
    case feedSharePost = "feed_share_post"
    case artistShare = "artist_share"
  }

  /// `true` once `start()` has configured the SDK. Stays `false` on any build
  /// without a project token, which is what makes every other call a no-op.
  public private(set) static var isRunning = false

  /// Configures PostHog. Call once, early in app launch.
  ///
  /// Safe on a build with no token, and safe to call twice.
  public static func start() {
    guard !isRunning, let projectToken = Configuration.postHogProjectToken else {
      return
    }

    // Host is omitted: PostHogConfig defaults to PostHog US cloud. Set `host`
    // for a project in another region or on your own PostHog server.
    let config = PostHogConfig(projectToken: projectToken)

    // What Mixpanel's `trackAutomaticEvents` was collecting: app opened,
    // backgrounded, installed, updated — plus a `$screen` per UIViewController,
    // which Mixpanel never sent.
    config.captureApplicationLifecycleEvents = true
    config.captureScreenViews = true

    // Off on purpose. `captureElementInteractions` emits an event per tap: the
    // volume is high, and SwiftUI reports incomplete element metadata, so the
    // events arrive hard to read. Session replay records the customer's screen
    // and is a privacy-policy decision, not a toggle.
    config.captureElementInteractions = false
    config.sessionReplay = false

    PostHogSDK.shared.setup(config)
    isRunning = true
  }

  /// Records a product event.
  public static func capture(_ event: Event, _ properties: [String: Any]? = nil) {
    guard isRunning else { return }
    PostHogSDK.shared.capture(event.rawValue, properties: properties)
  }

  /// Whether PostHog currently reports this device as a signed-in user.
  ///
  /// Read from the SDK's own persisted storage rather than a flag of ours.
  /// The identity outlives the process — PostHog writes it to disk — so a
  /// process-local flag starts `nil` on every cold launch and would claim
  /// nobody was identified while PostHog still had the last user attached.
  /// `getDistinctId()` equals `getAnonymousId()` until `identify` runs, and
  /// both return "" before setup.
  private static var isIdentified: Bool {
    let distinctID = PostHogSDK.shared.getDistinctId()
    return !distinctID.isEmpty && distinctID != PostHogSDK.shared.getAnonymousId()
  }

  /// Attaches everything this device sends to a signed-in user.
  ///
  /// Mixpanel was never told who the user was, so every event it collected was
  /// anonymous and no funnel could follow one person across sessions. Drive
  /// this from `AuthClient.state` rather than from the login screen, so a
  /// session restored at launch identifies too.
  public static func identify(userID: String) {
    guard isRunning, !userID.isEmpty else { return }

    let distinctID = PostHogSDK.shared.getDistinctId()
    guard distinctID != userID else { return }

    // Somebody else is still attached. A session that ended while the app was
    // not running never got a `reset()`, so the previous user can still be on
    // the device at launch. Detach first — identifying over a live identity
    // links the new user's activity onto the old one's.
    if isIdentified {
      PostHogSDK.shared.reset()
    }

    PostHogSDK.shared.identify(userID)
  }

  /// Detaches the user on sign-out, so the next person on this device starts a
  /// new anonymous identity rather than inheriting the last one's.
  ///
  /// Does nothing when nobody is identified. That guard is load-bearing:
  /// `AuthClient` publishes `.nosession` on every cold launch of a signed-out
  /// app, and `PostHogSDK.reset()` mints a new anonymous id each time it runs.
  /// Without it, one person simply reopening the app would count as a new user
  /// per launch.
  public static func reset() {
    guard isRunning, isIdentified else { return }
    PostHogSDK.shared.reset()
  }
}
