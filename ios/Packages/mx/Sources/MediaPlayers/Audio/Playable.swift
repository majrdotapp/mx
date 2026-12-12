import Foundation

public protocol Playable: AnyObject {
  func play()
  func pause()
  func mute()
  func unmute()

  var isPlaying: Bool { get }
}

// class WeakPlayable {
//  weak var value: Playable?
//  init(value: Playable) {
//    self.value = value
//  }
// }
