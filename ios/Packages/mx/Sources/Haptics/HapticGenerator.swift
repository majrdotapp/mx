import Foundation
import UIKit

public protocol HapticGenerator {
  func tick(intensity: Float, sharpness: Float)
  func generate(_ notificationType: UINotificationFeedbackGenerator.FeedbackType)
}
