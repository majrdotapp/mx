import AVKit
import Foundation
import UIKit

public class PlayerView: UIView {
  override public init(frame: CGRect) {
    print("PlayerView init")
    super.init(frame: frame)
  }

  @available(*, unavailable)
  public required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  // Override the property to make AVPlayerLayer the view's backing layer.
  override public static var layerClass: AnyClass { AVPlayerLayer.self }

  public var player: AVPlayer? {
    didSet {
      playerLayer.player = player
    }
  }

  public var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
}
