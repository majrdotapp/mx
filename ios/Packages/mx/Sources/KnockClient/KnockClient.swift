import Auth
import Combine
import Configuration
import Foundation
import Knock
import UIKit

/// Owns the app's Knock session and the notification feed behind "What's New".
///
/// Knock 1.x moved to a shared instance: `Knock.shared.setup` once, then an
/// async `signIn` per user, then an async `FeedManager`. This type keeps that
/// off the call sites — read `KnockClient.shared.feedManager` as before.
///
/// Main-actor isolated because connecting is now asynchronous and `feedManager`
/// is `@Published`: without it the assignment lands on a background executor
/// and publishes from off the main thread.
@MainActor
public class KnockClient: ObservableObject {
  public static var shared: KnockClient = .init()

  /// The live feed, once Knock is set up and a user is signed in.
  ///
  /// Published because building it is asynchronous in 1.x. Anything reading it
  /// synchronously at init time finds `nil`. Readers should key their fetches
  /// off `feedRefreshToken` rather than off this — it fires once the manager is
  /// live, and again every time the contents may have changed.
  @Published public private(set) var feedManager: Knock.FeedManager?

  /// Bumped whenever the feed's contents may have changed: the feed just came
  /// up, Knock pushed a `new-message`, or the app returned to the foreground.
  ///
  /// Readers subscribe to this instead of to the socket. Every call site that
  /// registered its own `new-message` handler was one handler per artist cell
  /// on a channel the SDK throws away on the next foreground — so the feed went
  /// quiet after the first backgrounding and the What's New bell went stale.
  @Published public private(set) var feedRefreshToken = 0

  private var cancellable: AnyCancellable?

  /// Held so the observer is registered exactly once.
  private var foregroundObserver: NSObjectProtocol?

  /// True between a sign-in and the matching sign-out.
  ///
  /// A Bool rather than the signed-in user's id, because there is no such id to
  /// compare: `KNOCK_FEED_USER_ID` is a build-wide constant, so every session
  /// produces the identical string and comparing it cannot tell one session
  /// from the next.
  private var isActive = false

  /// Bumped on every auth transition. A queued operation captures the value it
  /// was created with and re-checks it after each await.
  ///
  /// `isActive` alone cannot do this: sign-out followed by a fresh sign-in
  /// leaves it `true` again, so the superseded connect sees its own guard pass
  /// and opens a socket the queued disconnect immediately closes.
  private var generation = 0

  /// Whether `Knock.shared` has a user signed in.
  ///
  /// Tracked apart from `isActive` because the two can disagree: the feed can
  /// fail to build after `signIn` already succeeded. Sign-out keys off this, or
  /// a failed connect leaves the SDK signed in with this device's push token
  /// still registered to a user who has left.
  private var isSignedIn = false

  /// `setup` configures the process-wide instance and only needs to run once.
  private var isSetUp = false

  /// The tail of the auth-transition queue.
  ///
  /// Signing in and building the feed both await the network, so without this a
  /// sign-out can interleave with the connect it is meant to undo — two feed
  /// sockets open, or a stale cleanup signs out the session that replaced it.
  /// Each transition waits for the previous one, which makes the orderings
  /// below the only ones that exist.
  private var work: Task<Void, Never>?

  init() {
    cancellable = AuthClient.shared.$state
      .sink { [weak self] authState in
        guard let self else { return }

        switch authState {
        case .authenticated:
          // `.authenticated` re-emits on every token refresh. Rebuilding each
          // time stacks live feed connections.
          guard !self.isActive else { return }
          self.isActive = true
          let generation = self.nextGeneration()
          self.enqueue { await self.connect(generation: generation) }

        case .nosession:
          guard self.isActive || self.isSignedIn else { return }
          self.isActive = false
          self.enqueue { await self.disconnect() }

        default:
          break
        }
      }
  }

  private func nextGeneration() -> Int {
    generation += 1
    return generation
  }

  /// Whether the operation that started at `generation` is still the live one.
  private func isCurrent(_ generation: Int) -> Bool {
    isActive && generation == self.generation
  }

  /// Drop the latch after a failed connect so a later `.authenticated` can try
  /// again — a token refresh re-emits one, so recovery needs no retry loop.
  ///
  /// Leaving it set is what makes a transient failure permanent: every later
  /// emission is rejected as a duplicate and What's New stays empty until the
  /// user signs out and back in. Guarded so a superseded attempt cannot clear
  /// the latch out from under the connect that replaced it.
  private func releaseIfCurrent(_ generation: Int) {
    guard isCurrent(generation) else { return }
    isActive = false
  }

  /// Runs `operation` after every transition already queued.
  private func enqueue(_ operation: @escaping () async -> Void) {
    let previous = work
    work = Task {
      await previous?.value
      await operation()
    }
  }

  private func connect(generation: Int) async {
    // Signed out, or superseded by a newer sign-in, while this sat in the queue.
    // The `disconnect` behind us owns the cleanup either way.
    guard isCurrent(generation) else { return }

    guard let knockPublishableKey = Configuration.knockPublishableKey,
          let knockFeedID = Configuration.knockFeedID
    else {
      releaseIfCurrent(generation)
      return
    }

    // An empty user ID would sign in to Knock as user "" — a shared
    // anonymous identity, not this customer's feed. Bail like a missing key.
    guard let feedUserID = Configuration.knockFeedUserID, !feedUserID.isEmpty else {
      releaseIfCurrent(generation)
      return
    }
    let userID = feedUserID.lowercased()

    if !isSetUp {
      do {
        try await Knock.shared.setup(
          publishableKey: knockPublishableKey,
          pushChannelId: nil,
          options: nil
        )
        isSetUp = true
      } catch {
        print("Failed to set up Knock: \(error.localizedDescription)")
        releaseIfCurrent(generation)
        return
      }
    }

    guard isCurrent(generation) else { return }

    await Knock.shared.signIn(userId: userID, userToken: nil)
    isSignedIn = true

    // Bail rather than open a socket a queued `disconnect` is about to close.
    // Not a leak: that `disconnect` runs after this returns and sees
    // `isSignedIn`, so the sign-out still happens.
    guard isCurrent(generation) else { return }

    // The async initializer, deliberately. `FeedManager`'s synchronous
    // initializer assigns its `feedModule` inside a detached Task, so the
    // manager it hands back is not usable yet and `connectToFeed()` trips over
    // an implicitly unwrapped nil.
    guard let feedManager = try? await Knock.FeedManager(feedId: knockFeedID) else {
      print("Failed to initialize Knock feed manager")
      releaseIfCurrent(generation)
      return
    }

    guard isCurrent(generation) else {
      feedManager.disconnectFromFeed()
      return
    }

    // The SDK reconnects on foreground through `Knock.shared.feedManager`, not
    // through whatever reference the caller kept. Leave this unset and the feed
    // goes quiet after the first backgrounding.
    Knock.shared.feedManager = feedManager
    feedManager.connectToFeed()

    self.feedManager = feedManager

    registerFeedHandler(feedManager)
    observeForeground()
    feedRefreshToken += 1
  }

  /// Subscribes to the live feed channel.
  ///
  /// Re-run on every foreground, because `connectToFeed()` builds a new channel
  /// and handlers live on the channel, not on the manager.
  private func registerFeedHandler(_ feedManager: Knock.FeedManager) {
    feedManager.on(eventName: "new-message") { [weak self] _ in
      Task { @MainActor in
        self?.feedRefreshToken += 1
      }
    }
  }

  /// Re-subscribes and refreshes when the app comes back to the foreground.
  ///
  /// Registered here rather than in `init` on purpose: the SDK's `FeedManager`
  /// adds its own foreground observer when it is built, and that observer
  /// reconnects the feed. Adding ours afterwards puts us behind it, so we
  /// re-subscribe to the channel it has just replaced.
  private func observeForeground() {
    guard foregroundObserver == nil else { return }

    foregroundObserver = NotificationCenter.default.addObserver(
      forName: UIApplication.didBecomeActiveNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      Task { @MainActor in
        guard let self, let feedManager = self.feedManager else { return }
        self.registerFeedHandler(feedManager)

        // Refresh outright rather than waiting for the next `new-message`.
        // Anything Knock published while the app was backgrounded arrived on a
        // disconnected socket, so the only way to see it is to ask.
        self.feedRefreshToken += 1
      }
    }
  }

  private func disconnect() async {
    feedManager?.disconnectFromFeed()
    feedManager = nil
    Knock.shared.feedManager = nil

    // Tell readers to re-run: with no feed manager their fetch is a no-op that
    // clears nothing, so a signed-out user would keep seeing the last feed.
    feedRefreshToken += 1

    guard isSignedIn else { return }

    // Unregisters the device token for the signed-out user so they stop
    // receiving pushes meant for this device. Clear the flag only once that
    // succeeds — clearing first and swallowing the error means a later
    // `.nosession` is rejected as nothing-to-do and the device keeps receiving
    // pushes for someone who signed out.
    do {
      try await Knock.shared.signOut()
      isSignedIn = false
    } catch {
      print("Failed to sign out of Knock: \(error.localizedDescription)")
    }
  }

  // No `deinit` teardown. This is a singleton that never deallocates, so the
  // old one never ran; `disconnect()` on sign-out is the real teardown, and
  // `Knock.FeedManager` deregisters its own lifecycle observers.
}
