import AVFoundation
import Combine
import Helpers
import Models
import SwiftUI

public class VideoPlayer: Playable, ObservableObject {
  /// Playback time ticks at 10Hz. They live on their own ObservableObject so
  /// only scrubber views re-render on every tick, not every observer of the player.
  public final class PlaybackProgress: ObservableObject {
    @Published public internal(set) var elapsedTime: CMTime?
    @Published public internal(set) var duration: CMTime?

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
  }

  public let id = UUID()
  private let prefetchBufferDuration: TimeInterval = 6 // prefetch 6 seconds of video
  public var playerItem: AVPlayerItem!
  public var player: AVQueuePlayer!

  public let contentMode: ContentMode
  private let url: URL

  @Published public var isPlaying = false
  @Published public var isReady = false
  @Published public var duration: CMTime?
  public let progress = PlaybackProgress()

  private var cancelBag: Set<AnyCancellable> = []

  public var scrubberPosition: Double {
    return progress.scrubberPosition
  }
  
  public convenience init(url: URL, contentMode: ContentMode) {
    let asset = AVURLAsset(url: url)
    self.init(asset: asset, contentMode: contentMode)
    print("VideoPlayer init id: \(id.uuidString) url: \(url.absoluteString)")
  }
  
  public init(asset: AVURLAsset, contentMode: ContentMode) {
    playerItem = AVPlayerItem(asset: asset)
    
    self.contentMode = contentMode
    url = asset.url
    player = AVQueuePlayer(playerItem: playerItem)
    player.automaticallyWaitsToMinimizeStalling = false
    player.currentItem?.preferredForwardBufferDuration = prefetchBufferDuration
    
    player.actionAtItemEnd = .none
    
    if AudioManager.shared.isOverlayMuted {
      mute()
    }
    
    player.periodicTimePublisher(
      forInterval: CMTime(seconds: 0.1, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
    )
    .receive(on: RunLoop.main)
    .sink { [weak self] time in self?.progress.elapsedTime = time }
    .store(in: &cancelBag)

    player.publisher(for: \.currentItem?.duration)
      .receive(on: RunLoop.main)
      .sink { [weak self] duration in
        self?.duration = duration
        self?.progress.duration = duration
      }
      .store(in: &cancelBag)

    playerItem.publisher(for: \.isPlaybackLikelyToKeepUp)
      .combineLatest(player.publisher(for: \.rate))
      .receive(on: RunLoop.main)
      .sink { [weak self] isPlaybackLikelyToKeepUp, rate in
        guard let self else { return }
        print("VideoPlayer isPlaybackLikelyToKeepUp: \(isPlaybackLikelyToKeepUp), rate: \(rate)")
        self.isReady = isPlaybackLikelyToKeepUp
        let isAppActive = UIApplication.shared.applicationState == .active
        if self.isReady && self.isPlaying && rate == 0 && isAppActive {
          self.player.play()
        }
      }
      .store(in: &cancelBag)

    playerItem.publisher(for: \.status)
      .receive(on: RunLoop.main)
      .sink { [weak self] status in
        guard let self else { return }
        if status == .readyToPlay && self.isPlaying {
          print("VideoPlayer status: readyToPlay! url: \(self.url.absoluteString)")
          self.player.play()
        }
      }
      .store(in: &cancelBag)

    NotificationCenter.default.addObserver(
      self,
      selector: #selector(playerItemDidReachEnd(notification:)),
      name: .AVPlayerItemDidPlayToEndTime,
      object: player?.currentItem
    )

    NotificationCenter.default.addObserver(
      self, selector: #selector(appEnteredBackgound),
      name: UIApplication.didEnterBackgroundNotification,
      object: nil
    )

    NotificationCenter.default.addObserver(
      self,
      selector: #selector(appEnteredForeground),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )

    player.publisher(for: \.error)
      .sink { [weak self] error in
        guard let self else { return }
        if let error = error {
          print(
            "VideoPlayer error: \(error.localizedDescription) id: \(self.id.uuidString) url: \(self.url.absoluteString)"
          )
        }
      }.store(in: &cancelBag)

    AudioManager.shared.$isOverlayMuted
      .sink { [weak self] isMuted in
        guard let self else { return }
        if isMuted {
          self.mute()
        } else {
          self.unmute()
        }
      }.store(in: &cancelBag)

    player.publisher(for: \.timeControlStatus)
      .map { [weak self] status in
        print("VideoPlayer: url: \(self?.url.absoluteString ?? "") status: \(status)")
        switch status {
        case .playing:
          return true
        default:
          return false
        }
      }
      .removeDuplicates()
      .receive(on: RunLoop.main)
      .sink(receiveValue: { [weak self] isPlaying in
        guard let self else { return }
        if isPlaying {
          AudioManager.shared.addOverlay(withID: self.id)
        } else {
          AudioManager.shared.removeOverlay(withID: self.id)
        }
      })
      .store(in: &cancelBag)
  }
  
  @objc func playerItemDidReachEnd(notification: Notification) {
    if let playerItem = notification.object as? AVPlayerItem {
      playerItem.seek(to: CMTime.zero, completionHandler: nil)
    }
  }
  
  public func play() {
    print("VideoPlayer play id: \(id.uuidString) url: \(url.absoluteString)")
    isPlaying = true
    // tell the player to start buffering beyond the initial prefetchBufferDuration
    player.currentItem?.preferredForwardBufferDuration = 0
    player.play()
  }
  
  public func pause() {
    print("VideoPlayer pause id: \(id.uuidString) url: \(url.absoluteString)")
    isPlaying = false
    // revert back to initial prefetchBufferDuration
    player.currentItem?.preferredForwardBufferDuration = prefetchBufferDuration
    player.pause()
    player.seek(to: CMTime.zero)
  }
  
  public func mute() {
    print("VideoPlayer mute id: \(id.uuidString) url: \(url.absoluteString)")
    player.isMuted = true
  }

  public func unmute() {
    print("VideoPlayer unmute id: \(id.uuidString) url: \(url.absoluteString)")
    player.isMuted = false
  }
  
  @objc func appEnteredBackgound() {
    player?.pause()
  }
  
  @objc func appEnteredForeground() {
    print("VideoPlayer appEnteredForeground id: \(id.uuidString) videoURL: \(url.absoluteString). isPlaying: \(isPlaying)")

    if isPlaying {
      play()
    }
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
    // The timeControlStatus sink hops to the main runloop; if this player
    // deallocates before that delivery, the overlay ID would leak and keep
    // the main player ducked forever. Remove it here like AudioPlayer does.
    AudioManager.shared.removeOverlay(withID: id)
    print("VideoPlayer deinit id: \(id.uuidString) url: \(url.absoluteString)")
  }
}
