import AVKit
import Foundation
import SwiftUI

public struct PlayerViewControllerRepresented: UIViewControllerRepresentable {
  @ObservedObject public var player: VideoPlayer
  public var hideSpinner = false

  public init(player: VideoPlayer, hideSpinner: Bool = false) {
    self.player = player
    self.hideSpinner = hideSpinner
  }

  public func makeUIViewController(context: Context) -> PlayerViewController {
    print("PlayerViewControllerRepresented makeUIViewController")
    let vc = PlayerViewController(hideSpinner: hideSpinner)
    vc.player = player
    return vc
  }

  public func updateUIViewController(_ uiViewController: PlayerViewController, context: Context) {
    // Only re-attach when the player actually changed; assigning on every
    // SwiftUI update would re-bind the AVPlayerLayer each render.
    if player !== uiViewController.player {
      uiViewController.player = player
    }
  }
}
