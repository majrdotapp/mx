import CoreHaptics
import Foundation
import UIKit

public class Haptics: HapticGenerator {
  public static let shared: Haptics = .init()
  private var hapticEngine: CHHapticEngine?
  private var generator: UINotificationFeedbackGenerator
  
  public init() {
    self.generator = UINotificationFeedbackGenerator()
    startEngine()
  }
  
  public func startEngine() {
    print("Haptics: preparing haptics engine")
    guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
    
    do {
      hapticEngine = try CHHapticEngine()
      try hapticEngine?.start()
    } catch {
      print("Haptics: There was an error creating the engine: \(error.localizedDescription)")
    }
  }
  
  public func stopEngine() {
    hapticEngine?.stop()
  }
  
  public func tick(intensity: Float = 1, sharpness: Float = 1) {
    // make sure that the device supports haptics
    guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
    
    var events = [CHHapticEvent]()
    
    // create one intense, sharp tap
    let intensity = CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity)
    let sharpness = CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)
    let event = CHHapticEvent(eventType: .hapticTransient, parameters: [intensity, sharpness], relativeTime: 0)
    events.append(event)
    
    // convert those events into a pattern and play it immediately
    do {
      let pattern = try CHHapticPattern(events: events, parameters: [])
      let player = try hapticEngine?.makePlayer(with: pattern)
      try player?.start(atTime: 0)
    } catch {
      print("Haptics: Failed to play pattern: \(error.localizedDescription).")
    }
  }
  
  public func generate(_ notificationType: UINotificationFeedbackGenerator.FeedbackType) {
    generator.notificationOccurred(notificationType)
  }
}
