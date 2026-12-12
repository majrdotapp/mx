import Combine
import Kingfisher
import MediaPlayer
import Models

public class MainAudioPlayer: AudioPlayer {
  public var artist: Artist
  public var song: Song
  public var tracks: [Track]
  public var playCommandTarget: Any?
  public var pauseCommandTarget: Any?
  private var cancelBag: Set<AnyCancellable> = []

  public var currentTrack: Track? {
    return self.tracks.first { track in
      guard let currentItem = self.player.currentItem,
            let asset = currentItem.asset as? AVURLAsset,
            let audio = track.audio
      else {
        return false
      }

      // Exact match, like itemWithURL: the items were built from
      // audio.url, and a substring test let a path that prefixes another
      // (track1 vs track10) claim the wrong track.
      return asset.url == audio.url
    }
  }

  override public func queueAndPlayImmediately(playerItem: AVPlayerItem?) {
    // Mirror super's early-out so a no-op stays a no-op: play() below would
    // otherwise resume a paused player when no item was queued.
    guard playerItem != nil, player.currentItem != nil else { return }
    super.queueAndPlayImmediately(playerItem: playerItem)
    // super restarts the raw AVPlayer, which skips this class's session
    // setup. A track selected after pause() released the session would play
    // inactive under .mixWithOthers — mixed with whatever audio the release
    // let resume. play() restores the exclusive category and activation.
    play()
  }

  override public func play() {
    try? AVAudioSession.sharedInstance().setCategory(.playback, options: [])
    try? AVAudioSession.sharedInstance().setActive(true)
    AudioManager.shared.sessionOwner = self

    player.play()
    updateNowPlayingPlaybackState()
  }

  override public func didStartPlaying() {
    print("MainAudioPlayer didStartPlaying")
    if AudioManager.shared.mainAudioPlayer !== self {
      AudioManager.shared.mainAudioPlayer = self
    }
  }

  override public func didStopPlaying() {
    print("MainAudioPlayer didStopPlaying")
  }

  override public func pause() {
    pause(releasingSession: true)
  }

  /// `releasingSession: false` is for the player-swap path only: when a new
  /// main player starts, it has already activated the process-wide session,
  /// and the outgoing player deactivating it here would silence the track
  /// that just began.
  ///
  /// The ownership check backstops every other path into `pause()` —
  /// including `deinit`, which dispatches here virtually: a superseded
  /// player deallocating after its replacement called play() must not
  /// deactivate the session under the new track. Ownership follows the last
  /// play(), not `mainAudioPlayer`: a player paused while it still buffers
  /// its first item was never registered as main, yet it activated the
  /// session and must release it.
  public func pause(releasingSession: Bool) {
    player.pause()
    updateNowPlayingPlaybackState()

    guard releasingSession, AudioManager.shared.sessionOwner === self else { return }
    try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
    // Release the session so audio this app interrupted (another app's music)
    // gets its resume notification — holding the exclusive session while
    // paused kept the rest of the phone silent. play() re-activates.
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }

  // The lock screen extrapolates position from elapsed time + rate, so a seek
  // must re-publish both. AVPlayer's seek is asynchronous — reading
  // currentTime() right after would publish the PRE-seek position on a slow
  // asset — so publish the computed destination instead.
  override public func seek(_ progress: Double) {
    super.seek(progress)
    var destination: Double?
    if let seconds = duration?.seconds, seconds.isFinite, progress.isFinite {
      destination = seconds * progress
    }
    updateNowPlayingPlaybackState(elapsedOverride: destination)
  }

  override public func seekForward() {
    super.seekForward()
    updateNowPlayingPlaybackState(elapsedOverride: seekDestination(offset: seekDuration))
  }

  override public func seekBackward() {
    super.seekBackward()
    updateNowPlayingPlaybackState(elapsedOverride: seekDestination(offset: -seekDuration))
  }

  /// Mirrors `AudioPlayer.seek(offset:)`'s clamping exactly, so the elapsed
  /// time published to the lock screen is the position the seek actually
  /// lands on — nil when the base implementation would skip the seek.
  private func seekDestination(offset: Double) -> Double? {
    guard let duration = duration?.seconds, duration.isFinite else { return nil }
    var destination = player.currentTime().seconds + offset
    guard destination.isFinite else { return nil }
    if destination < 0 { destination = 0 }
    guard destination < duration else { return nil }
    return destination
  }

  override public func mute() {
    self.player.volume = 0.05
  }

  override public func unmute() {
    self.player.volume = 1.0
  }

  public init(artist: Artist, song: Song, isLooping: Bool = false) {
    print("MainAudioPlayer init")
    self.artist = artist
    self.song = song
    self.tracks = song.tracks.filter { $0.type == .master }
    super.init(urls: self.tracks.compactMap { $0.audio?.url }, isLooping: isLooping)

    Publishers.CombineLatest(
      AudioManager.shared.$isOverlayMuted, AudioManager.shared.$isOverlayPlaying
    )
    .map { $0 == false && $1 == true }
    .removeDuplicates()
    .sink { [weak self] shouldDuck in
      guard let self else { return }
      if shouldDuck {
        self.mute()
      } else {
        self.unmute()
      }
    }
    .store(in: &self.cancelBag)

    // setupNowPlaying otherwise runs only once, when AudioManager registers
    // the player — the lock screen would show the first track forever.
    // Rebuild the metadata whenever the queue moves to another item, but only
    // while this instance owns the lock screen (Listen constructs players
    // that may never become main; they must not stomp the current info).
    $currentItem
      .removeDuplicates()
      .receive(on: RunLoop.main)
      .sink { [weak self] _ in
        guard let self, AudioManager.shared.mainAudioPlayer === self else { return }
        self.setupNowPlaying()
      }
      .store(in: &self.cancelBag)
  }

  public func setupRemoteTransportControls() {
    // Get the shared MPRemoteCommandCenter
    let commandCenter = MPRemoteCommandCenter.shared()

    // Add handler for Play Command
    self.playCommandTarget = commandCenter.playCommand.addTarget { [weak self] _ in
      guard let self else { return .commandFailed }
      if self.player.rate == 0.0 {
        self.play()
        return .success
      }
      return .commandFailed
    }

    // Add handler for Pause Command. Store the returned token so
    // removeRemoteTransportControls() can actually detach this handler;
    // otherwise stale [weak self] closures accumulate on the shared command
    // center across player swaps.
    self.pauseCommandTarget = commandCenter.pauseCommand.addTarget { [weak self] _ in
      guard let self else { return .commandFailed }
      if self.player.rate == 1.0 {
        self.pause()
        return .success
      }
      return .commandFailed
    }

    //        commandCenter.changePlaybackPositionCommand.addTarget(handler: { (event) in
    //            // Handle position change
    //            return .success
    //        })
  }

  public func retrieveImageAsync(with url: URL) async -> UIImage? {
    await withCheckedContinuation { continuation in
      KingfisherManager.shared.retrieveImage(with: url) { result in
        switch result {
        case .success(let image):
          continuation.resume(returning: image.image)
        default:
          continuation.resume(returning: nil)
        }
      }
    }
  }

  public func removeRemoteTransportControls() {
    let commandCenter = MPRemoteCommandCenter.shared()
    commandCenter.playCommand.removeTarget(self.playCommandTarget)
    commandCenter.pauseCommand.removeTarget(self.pauseCommandTarget)
  }

  public func getArtwork() async -> UIImage? {
    guard let url = self.currentTrack?.coverImage?.url,
          let image = await retrieveImageAsync(with: url)
    else {
      return nil
    }

    return image
  }

  /// The in-flight metadata rebuild. Rapid skipping launches one per
  /// transition, and artwork retrieval makes their completion order
  /// unpredictable — each new rebuild cancels the previous one so an older
  /// track's metadata can never land after a newer track's.
  private var nowPlayingTask: Task<Void, Never>?

  public func setupNowPlaying() {
    // A dynamically queued item (voice memo, commentary) resolves to no
    // entry in `tracks`, which only knows master tracks. Publishing anyway
    // would blank the lock screen for the duration of that item — keeping
    // the surrounding master track's metadata is the lesser wrong.
    guard let track = currentTrack else { return }

    nowPlayingTask?.cancel()
    nowPlayingTask = Task { [weak self] in
      guard let self else { return }

      // The item this rebuild describes. If the queue moves on before the
      // artwork arrives, this rebuild is stale and must not publish.
      let describedItem = self.player.currentItem

      // Prepare the slow half (artwork) off the main actor first; the
      // time-sensitive keys are read at PUBLISH time below, after the await —
      // snapshotting them here would overwrite any pause or seek the listener
      // performed while the artwork was still loading.
      var nowPlayingInfo = [String: Any]()
      nowPlayingInfo[MPMediaItemPropertyTitle] = track.title

      if let image = await self.getArtwork() {
        let artwork = MPMediaItemArtwork(boundsSize: CGSize(width: 60, height: 60)) {
          _ -> UIImage in
          image
        }

        nowPlayingInfo[MPMediaItemPropertyArtwork] = artwork
      }

      // Still-current AND still-owner: a player replaced as main while its
      // artwork loaded must not overwrite its successor's lock screen.
      guard !Task.isCancelled,
            self.player.currentItem === describedItem,
            AudioManager.shared.mainAudioPlayer === self
      else { return }

      nowPlayingInfo[MPNowPlayingInfoPropertyElapsedPlaybackTime] =
        self.player.currentItem?.currentTime().seconds
      nowPlayingInfo[MPMediaItemPropertyPlaybackDuration] =
        self.player.currentItem?.asset.duration.seconds
      nowPlayingInfo[MPNowPlayingInfoPropertyPlaybackRate] = self.player.rate

      await MainActor.run {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nowPlayingInfo
      }
    }
  }

  public func removeNowPlaying() {
    // Runs when this player stops being main — its pending rebuild must die
    // with the ownership, not race the next player's first rebuild.
    nowPlayingTask?.cancel()
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
  }

  /// Patches only the time-sensitive keys in place after a play, pause, or
  /// seek. The full metadata (title/artwork) is rebuilt by setupNowPlaying
  /// when the track changes.
  private func updateNowPlayingPlaybackState(elapsedOverride: Double? = nil) {
    guard AudioManager.shared.mainAudioPlayer === self else { return }

    var nowPlayingInfo = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
    nowPlayingInfo[MPNowPlayingInfoPropertyElapsedPlaybackTime] =
      elapsedOverride ?? player.currentItem?.currentTime().seconds
    nowPlayingInfo[MPNowPlayingInfoPropertyPlaybackRate] = player.rate
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nowPlayingInfo
  }
}
