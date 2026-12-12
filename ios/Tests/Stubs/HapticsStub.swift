import Foundation
import Haptics
import UIKit

struct HapticsStub: HapticGenerator {
  var _tick: ((Float, Float) -> Void)?
  var _generate: ((UINotificationFeedbackGenerator.FeedbackType) -> Void)?

  init(tick: ((Float, Float) -> Void)? = nil, generate: ((UINotificationFeedbackGenerator.FeedbackType) -> Void)? = nil) {
    self._tick = tick
    self._generate = generate
  }

  func tick(intensity: Float, sharpness: Float) {
    _tick?(intensity, sharpness)
  }

  func generate(_ notificationType: UINotificationFeedbackGenerator.FeedbackType) {
    _generate?(notificationType)
  }
}
