import AVKit
import Combine
import Foundation

public class AudioManager: ObservableObject {
  public static var shared = AudioManager()

  @Published public var isOverlayMuted: Bool
  @Published public var isOverlayPlaying: Bool
  @Published public var isMainAudioPlaying: Bool
  /// The main player was asked to play and is buffering.
  @Published public var isMainAudioWaiting = false
  /// The song whose Listen screen is on top. Its cassette face already shows
  /// play state, so the floating Now Playing button hides while that song is
  /// the one playing.
  @Published public var foregroundSongID: UUID?

  /// The main player that last activated the audio session. A player
  /// registers as `mainAudioPlayer` only once audio starts, so a player still
  /// buffering its first item owns the session without being main.
  weak var sessionOwner: MainAudioPlayer?

  private var overlays: Set<UUID> = []
  private var cancelBag: Set<AnyCancellable> = []

  // Whether the main player was audibly playing when the current audio-session
  // interruption began — .shouldResume must only restart playback the
  // interruption itself stopped.
  private var wasPlayingBeforeInterruption = false
  private var mainAudioPlayerCancellable: AnyCancellable?

  public init() {
    self.isOverlayMuted = true
    self.isOverlayPlaying = false
    self.isMainAudioPlaying = false

    $isOverlayMuted
      .receive(on: RunLoop.main)
      .sink(receiveValue: { [weak self] isMuted in
        guard let self else { return }
        if isMuted {
          if self.isMainAudioPlaying == false {
            try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
          }
        } else {
          try? AVAudioSession.sharedInstance().setCategory(.playback, options: [])
        }
      })
      .store(in: &cancelBag)

    // A phone call or Siri interrupts the audio session and iOS halts
    // playback with the session deactivated. Without handling, the player's
    // published state stays "playing" and nothing ever resumes. AudioManager
    // owns session category policy, so the observers live here.
    NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification)
      .receive(on: RunLoop.main)
      .sink { [weak self] notification in
        guard let self,
              let rawType = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: rawType)
        else { return }

        switch type {
        case .began:
          // Remember whether the interruption stopped anything: .shouldResume
          // arrives even when the player was already paused, and resuming
          // then would start unexpected audible music at the end of a call.
          // timeControlStatus, not isPlaying: a remote track still BUFFERING
          // (.waitingToPlayAtSpecifiedRate) maps to isPlaying == false, but
          // the user asked for playback — that intent must survive the
          // interruption.
          self.wasPlayingBeforeInterruption =
            self.mainAudioPlayer.map { $0.player.timeControlStatus != .paused } ?? false
          // iOS already stopped the audio; pause explicitly so isPlaying and
          // the UI reflect reality (the queue and position are untouched).
          self.mainAudioPlayer?.pause()
        case .ended:
          let rawOptions =
            notification.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
          let options = AVAudioSession.InterruptionOptions(rawValue: rawOptions)
          if options.contains(.shouldResume), self.wasPlayingBeforeInterruption {
            // play() reactivates the session (setCategory + setActive)
            // before starting the player.
            self.mainAudioPlayer?.play()
          }
          self.wasPlayingBeforeInterruption = false
        @unknown default:
          break
        }
      }
      .store(in: &cancelBag)

    // Unplugging headphones (.oldDeviceUnavailable) must pause — playback
    // must never continue out of the speaker after the route disappears.
    NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)
      .receive(on: RunLoop.main)
      .sink { [weak self] notification in
        guard let self,
              let rawReason = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let reason = AVAudioSession.RouteChangeReason(rawValue: rawReason),
              reason == .oldDeviceUnavailable
        else { return }

        self.mainAudioPlayer?.pause()
        // The unplug supersedes any pending interruption resume: without
        // this, an interruption ending with .shouldResume would undo this
        // pause and send the music through the speaker.
        self.wasPlayingBeforeInterruption = false
      }
      .store(in: &cancelBag)
  }

  /// The player that owns Now Playing and the lock screen.
  ///
  /// A computed property over `_mainAudioPlayer`, not a stored property with
  /// observers, because of how the outgoing player dies. With a stored
  /// property, replacing it drops the old player's last reference *inside*
  /// the setter's write access. Its deinit pauses, the pause reads
  /// `mainAudioPlayer`, and the runtime aborts: "Fatal access conflict".
  /// In C terms, the setter freed the old value while still holding the
  /// variable's lock, and the destructor tried to read the variable.
  ///
  /// Here the setter holds the old player in `outgoing` until the store has
  /// finished, so its deinit, if this was the last reference, runs after the
  /// access ends and reads a settled value.
  public var mainAudioPlayer: MainAudioPlayer? {
    get { _mainAudioPlayer }
    set {
      let outgoing = _mainAudioPlayer
      print("MainAudioPlayer replacing: \(String(describing: outgoing)) with \(String(describing: newValue))")

      if let outgoing {
        outgoing.removeRemoteTransportControls()
        outgoing.removeNowPlaying()
        // The replacement has already activated the shared audio session and
        // begun playback — the outgoing player must not deactivate it.
        outgoing.pause(releasingSession: newValue == nil)
      }

      _mainAudioPlayer = newValue

      if let newPlayer = newValue {
        newPlayer.setupNowPlaying()
        newPlayer.setupRemoteTransportControls()

        // Replace (not accumulate) the subscription so only the current main
        // player drives isMainAudioPlaying. Reassigning the cancellable tears
        // down the previous player's subscription.
        mainAudioPlayerCancellable = newPlayer.player.publisher(for: \.timeControlStatus)
          .receive(on: RunLoop.main)
          .sink { [weak self] status in
            self?.isMainAudioPlaying = status == .playing
            self?.isMainAudioWaiting = status == .waitingToPlayAtSpecifiedRate
          }
      } else {
        mainAudioPlayerCancellable = nil
        isMainAudioPlaying = false
        isMainAudioWaiting = false
      }

      // The outgoing player is released here, after every access above has
      // ended. Its deinit may read mainAudioPlayer; that is now safe.
      withExtendedLifetime(outgoing) {}
    }
  }

  private var _mainAudioPlayer: MainAudioPlayer?

  // Callers arrive from the main thread, AVFoundation KVO threads, and deinits.
  // All reads and writes of `overlays` happen on the main queue so the set and
  // isOverlayPlaying can never race or get stuck out of sync.
  public func addOverlay(withID id: UUID) {
    DispatchQueue.main.async {
      guard !self.overlays.contains(id) else { return }
      self.overlays.insert(id)
      self.isOverlayPlaying = true
      print("AudioManager addOverlay \(id.uuidString). new count: \(self.overlays.count)")
    }
  }

  public func removeOverlay(withID id: UUID) {
    DispatchQueue.main.async {
      guard self.overlays.contains(id) else { return }
      self.overlays.remove(id)
      print("AudioManager removeOverlay \(id.uuidString). new count: \(self.overlays.count)")
      if self.overlays.isEmpty {
        self.isOverlayPlaying = false
      }
    }
  }
}
