import AVFoundation
import Combine
import Helpers

public class AudioPlayer: ObservableObject, Playable {
  public let id = UUID()
  private var playerItems: [AVPlayerItem]

  public var player: AVQueuePlayer!
  public var isLooping: Bool

  @Published public var isPlaying = false
  /// Play was asked for but audio has not started: the player is buffering.
  /// `isPlaying` is false in this state too, so without this a slow stream
  /// looks the same as paused.
  @Published public var isWaiting = false
  @Published public var duration: CMTime?
  @Published public var elapsedTime: CMTime?
  @Published public var currentItem: AVPlayerItem?

  // Internal, not private: MainAudioPlayer mirrors the skip distance when it
  // publishes the seek destination to the lock screen.
  let seekDuration = 15.0
  private var cancelBag: Set<AnyCancellable> = []

  // Index of the last master track (an item in playerItems) that played.
  // A dynamically queued voice memo is not in playerItems, so this is how
  // skip-previous knows which track to return to while a memo plays.
  private var lastMasterIndex = 0

  public var timeRemaining: Double? {
    guard let duration = duration?.seconds else {
      return nil
    }
    guard let elapsed = elapsedTime?.seconds else {
      return duration
    }
    return duration - elapsed
  }

  public var scrubberPosition: Double {
    if let elapsed = elapsedTime,
       let duration = duration
    {
      let position = elapsed.seconds / duration.seconds
      return position.isFinite ? position : 0
    } else {
      return 0
    }
  }

  public func formatTimestamp(_ timestamp: Double?) -> String {
    Helpers.formatTimestamp(timestamp)
  }

  public func itemWithURL(_ url: URL) -> AVPlayerItem? {
    return playerItems.first { item in
      guard let asset = item.asset as? AVURLAsset else {
        return false
      }

      return asset.url == url
    }
  }

  public convenience init(url: URL, isLooping: Bool = false) {
    self.init(urls: [url], isLooping: isLooping)
  }

  public init(urls: [URL], isLooping: Bool = false) {
    print("AudioPlayer init \(id)")

    self.isLooping = isLooping
    playerItems = urls.map { url in
      let asset = AVAsset(url: url)

      return AVPlayerItem(asset: asset)
    }

    player = AVQueuePlayer(items: playerItems)
    // We advance the queue ourselves in the DidPlayToEndTime handler. The default
    // .advance would advance a second time and skip tracks.
    player.actionAtItemEnd = .none

    subscribe()
  }

  public func play() {
    player.play()
  }

  public func didStartPlaying() {
    AudioManager.shared.addOverlay(withID: id)
  }

  public func didStopPlaying() {
    AudioManager.shared.removeOverlay(withID: id)
  }

  public func pause() {
    player.pause()
  }

  public func mute() {
    player.volume = 0.0
  }

  public func unmute() {
    player.volume = 1.0
  }

  public func subscribe() {
    player.periodicTimePublisher(
      forInterval: CMTime(seconds: 0.5, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
    )
    .receive(on: RunLoop.main)
    .sink { [weak self] time in self?.elapsedTime = time }
    .store(in: &cancelBag)

    player.publisher(for: \.timeControlStatus)
      .receive(on: RunLoop.main)
      .map { status in
        switch status {
        case .playing:
          return true
        default:
          return false
        }
      }
      .removeDuplicates()
      .sink(receiveValue: { [weak self] isPlaying in
        guard let self else { return }
        self.isPlaying = isPlaying

        if isPlaying {
          self.didStartPlaying()
        } else {
          self.didStopPlaying()
        }
      })
      .store(in: &cancelBag)

    player.publisher(for: \.timeControlStatus)
      .receive(on: RunLoop.main)
      .map { $0 == .waitingToPlayAtSpecifiedRate }
      .removeDuplicates()
      .sink { [weak self] isWaiting in self?.isWaiting = isWaiting }
      .store(in: &cancelBag)

    player.publisher(for: \.currentItem)
      .receive(on: RunLoop.main)
      .sink { [weak self] item in
        self?.currentItem = item

        if let item, let index = self?.playerItems.firstIndex(of: item) {
          self?.lastMasterIndex = index
        }
      }
      .store(in: &cancelBag)

    player.publisher(for: \.currentItem?.duration)
      .receive(on: RunLoop.main)
      .sink { [weak self] duration in self?.duration = duration }
      .store(in: &cancelBag)

    NotificationCenter.default.publisher(for: .AVPlayerItemDidPlayToEndTime)
      // The notification arrives on an arbitrary AVFoundation thread. The
      // handler mutates the queue, which UI-thread callers also mutate, so
      // hop to the main runloop like every other subscription in this class.
      .receive(on: RunLoop.main)
      .sink { [weak self] notification in
        guard let currentItem = notification.object as? AVPlayerItem else {
          return
        }

        // A dynamically queued item (a voice memo queued by TracksView) is
        // not in playerItems. With actionAtItemEnd = .none the player no
        // longer advances on its own, so move past it here; it is not
        // re-inserted, matching the old auto-advance behavior.
        if self?.playerItems.contains(currentItem) == false,
           currentItem == self?.player.currentItem
        {
          self?.player.advanceToNextItem()
          return
        }

        // An item ended: make sure it belongs to this player AND is still
        // the item the player is on. receive(on:) defers this handler a
        // runloop turn, so a manual selection or skip can land first — the
        // stale event must not advance (and double-skip) the new track.
        // With actionAtItemEnd = .none the player never advances on its
        // own, so in the legitimate case the ended item is still current.
        if self?.playerItems.contains(currentItem) == true,
           currentItem == self?.player.currentItem
        {
          // advance to next item
          self?.player.advanceToNextItem()

          // reset the time of the current (ended) item and add back to the queue
          currentItem.seek(to: CMTime.zero, completionHandler: nil)
          self?.player.insert(currentItem, after: nil)

          // the current item is the last in the original list
          // and we're not looping
          if currentItem == self?.playerItems.last,
             self?.isLooping == false
          {
            // Pause, then rebuild the queue from the first track. Manual
            // track selection (queueAndPlayImmediately) rotates the queue, so
            // seeking the player only rewinds whatever item happens to be next;
            // Play must restart the list from the top. Pausing first also
            // keeps play(at:) from resuming playback (it resumes only when
            // the rate is non-zero at rebuild time).
            self?.pause()
            self?.play(at: 0)
          }
        }
      }
      .store(in: &cancelBag)
  }

  /// The active preview boundary and fade, so a re-arm replaces the
  /// previous limit instead of stacking another observer that re-triggers
  /// the fade on every subsequent play-through.
  private var previewBoundaryObserver: Any?
  private var previewFadeTimer: Timer?

  /// Limits playback to a preview: at `start` seconds the volume fades out
  /// over `fadeDuration`, then the player pauses, rewinds, and restores
  /// volume. Used by the App Clip's 15-second song preview.
  public func limitToPreview(start: TimeInterval = 15, fadeDuration: TimeInterval = 10) {
    if let observer = previewBoundaryObserver {
      player.removeTimeObserver(observer)
    }
    previewFadeTimer?.invalidate()

    let previewTime = CMTime(seconds: start, preferredTimescale: 600)
    previewBoundaryObserver = player.addBoundaryTimeObserver(forTimes: [NSValue(time: previewTime)], queue: nil) { [weak self] in
      guard let self else { return }
      self.previewFadeTimer = self.player.fadeVolume(from: 1.0, to: 0.0, duration: Float(fadeDuration)) { [weak self] in
        self?.player.pause()
        self?.player.seek(to: .zero)
        self?.player.volume = 1.0
      }
    }
  }

  public func isCurrentItem(_ item: AVPlayerItem?) -> Bool {
    guard let item = item?.asset as? AVURLAsset,
          let currentItem = currentItem?.asset as? AVURLAsset
    else {
      return false
    }
    return currentItem.url == item.url
  }

  public func queueAndPlayImmediately(playerItem: AVPlayerItem?) {
    guard let playerItem = playerItem,
          let currentItem = player.currentItem
    else {
      return
    }

    // if new item is already in the queue, remove it first
    player.remove(playerItem)

    player.pause()
    playerItem.seek(to: CMTime.zero, completionHandler: nil)

    // rewind current item playback
    currentItem.seek(to: CMTime.zero, completionHandler: nil)
    // insert new item after current item
    player.insert(playerItem, after: currentItem)
    // advance to new item
    player.advanceToNextItem()
    // Insert the old current item back at the end of the queue — but only if
    // it belongs to the master list. An interrupted voice memo must not land
    // in the queue and replay after the album; the end-of-item handler makes
    // the same distinction for memos that finish naturally.
    if playerItems.contains(currentItem) {
      player.insert(currentItem, after: nil)
    }

    player.play()
  }

  /// Plays the audio at `url` from its start, whatever is playing now.
  ///
  /// A master track rebuilds the queue from that master, so the masters
  /// after it follow in order. queueAndPlayImmediately only splices the item
  /// ahead of the queue: stepping back from B to A in A, B, C left A, C, B,
  /// and the last-master stop after C dropped B. Any other kind (a demo, a
  /// voice memo, commentary) is not in the queue and plays once, ahead of
  /// the master continuation.
  public func playItem(with url: URL) {
    if let index = playerItems.firstIndex(where: { ($0.asset as? AVURLAsset)?.url == url }) {
      play(at: index)
      play()
    } else {
      queueAndPlayImmediately(playerItem: AVPlayerItem(url: url))
    }
  }

  private func seek(offset: Double) {
    guard
      let player = player,
      let duration = duration
    else {
      return
    }

    let currentElapsedTime = player.currentTime().seconds
    var destinationTime = currentElapsedTime + offset

    // A live or not-yet-loaded item reports NaN/indefinite times; Int64(NaN) traps.
    guard destinationTime.isFinite, duration.seconds.isFinite else {
      return
    }

    if destinationTime < 0 {
      destinationTime = 0
    }

    if destinationTime < duration.seconds {
      let newTime = CMTime(value: Int64(destinationTime * 1000 as Float64), timescale: 1000)
      player.seek(to: newTime)
    }
  }

  public func seek(_ progress: Double) {
    guard let seconds = duration?.seconds,
          seconds.isFinite,
          progress.isFinite
    else {
      return
    }

    let newTime = CMTime(
      value: Int64(seconds * progress * 1000 as Float64), timescale: 1000
    )

    player.seek(to: newTime)
  }

  public func seekForward() {
    seek(offset: seekDuration)
  }

  public func seekBackward() {
    seek(offset: -seekDuration)
  }

  func play(at itemIndex: Int) {
    // removeAllItems() stops the player, so capture the rate first and resume
    // after the rebuild — callers expect playback to continue across a skip.
    let wasPlaying = player.rate != 0

    player.removeAllItems()

    for index in itemIndex ..< playerItems.count {
      if let item = playerItems[safe: index] {
        if player.canInsert(item, after: nil) {
          item.seek(to: .zero, completionHandler: nil)
          player.insert(item, after: nil)
        }
      }
    }

    if wasPlaying {
      play()
    }
  }

  public func advanceToPreviousItem() {
    guard let currentIndex = playerItems.firstIndex(where: { $0 == currentItem }) else {
      // A dynamically queued voice memo (not in playerItems) is playing.
      // Previous returns to the master track that was playing before it.
      play(at: lastMasterIndex)
      return
    }

    if currentIndex > 0 {
      play(at: currentIndex - 1)
    } else {
      play(at: playerItems.count - 1)
    }
  }

  public func advanceToNextItem() {
    guard let currentIndex = playerItems.firstIndex(where: { $0 == currentItem }) else {
      // A dynamically queued voice memo (not in playerItems) is playing.
      // Next means the first upcoming master item: queueAndPlayImmediately
      // keeps the master continuation queued behind the memo, so advance
      // into it — or restart the list if the memo is somehow last.
      if player.items().count > 1 {
        player.advanceToNextItem()
      } else {
        play(at: 0)
      }
      return
    }

    if currentIndex < playerItems.count - 1 {
      player.advanceToNextItem()
    } else {
      play(at: 0)
    }
  }

  deinit {
    print("AudioPlayer deinit \(id)")
    self.pause()
    if let observer = previewBoundaryObserver {
      player.removeTimeObserver(observer)
    }
    previewFadeTimer?.invalidate()
    AudioManager.shared.removeOverlay(withID: id)
  }
}
