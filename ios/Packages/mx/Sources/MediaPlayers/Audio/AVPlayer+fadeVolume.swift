import AVFoundation

extension AVPlayer {
  /// Ramps `volume` in a straight line from `from` to `to` over `duration` seconds, then calls
  /// `completion`. The volume is computed from elapsed time, not summed in steps, so a late timer
  /// tick cannot overshoot the target.
  ///
  /// Returns the timer that drives the fade, so the caller can cancel it. Returns nil, and does not
  /// call `completion`, when `from` equals `to`. Call it on the main thread.
  func fadeVolume(from: Float, to: Float, duration: Float, completion: (() -> Void)? = nil) -> Timer? {
    volume = from
    guard from != to else { return nil }

    let start = Date()
    let length = TimeInterval(max(duration, 0))
    return Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] timer in
      guard let self else {
        timer.invalidate()
        return
      }
      let progress = length > 0 ? min(Date().timeIntervalSince(start) / length, 1) : 1
      self.volume = from + (to - from) * Float(progress)
      if progress >= 1 {
        timer.invalidate()
        completion?()
      }
    }
  }
}
