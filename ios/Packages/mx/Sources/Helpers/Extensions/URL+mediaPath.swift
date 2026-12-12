import Configuration
import Foundation

public extension URL {
  init?(mediaPath: String?) {
    guard mediaPath != nil else {
      return nil
    }

    self.init(string: "\(Configuration.mediaBaseURL)/\(mediaPath!)")
  }
}
