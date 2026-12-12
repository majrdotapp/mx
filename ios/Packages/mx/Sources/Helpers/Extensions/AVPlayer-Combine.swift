import AVFoundation
import Combine

public extension AVPlayer {
  /// Publishes the player's current time once per `interval` for as long as a subscriber holds on.
  ///
  /// Each subscription adds its own periodic time observer and removes it on cancel, as AVPlayer
  /// requires. Values arrive on the main queue.
  ///
  ///     player.periodicTimePublisher()
  ///       .sink { time in elapsed = time }
  ///       .store(in: &cancelBag)
  func periodicTimePublisher(
    forInterval interval: CMTime = CMTime(seconds: 0.5, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
  ) -> AnyPublisher<CMTime, Never> {
    Deferred { [weak self] () -> AnyPublisher<CMTime, Never> in
      guard let self else { return Empty().eraseToAnyPublisher() }
      let times = PassthroughSubject<CMTime, Never>()
      let observer = self.addPeriodicTimeObserver(forInterval: interval, queue: .main) { time in
        times.send(time)
      }
      return times
        .handleEvents(receiveCancel: { [weak self] in self?.removeTimeObserver(observer) })
        .eraseToAnyPublisher()
    }
    .eraseToAnyPublisher()
  }
}
