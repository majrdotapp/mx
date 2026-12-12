import AVKit
import Combine
import UIKit

public class PlayerViewController: UIViewController {
  private var cancelBag: Set<AnyCancellable> = []
  private var hideSpinner: Bool = false
  
  public var playerView: PlayerView! {
    self.view as? PlayerView
  }
  
  public var spinner: UIActivityIndicatorView!
  public var player: VideoPlayer? {
    didSet {
      if let player = player {
        self.playerView.player = player.player
        self.playerView.playerLayer.videoGravity = player.contentMode == .fit ? .resizeAspect : .resizeAspectFill
      } else {
        self.playerView.player = nil
      }
    }
  }
  
  public func setupPlayerView() {
    self.view = PlayerView()
  }
  
  public func setupSpinner() {
    self.spinner = UIActivityIndicatorView(style: .large)
    self.spinner.color = .white
    
    self.spinner.translatesAutoresizingMaskIntoConstraints = false
    self.view.addSubview(self.spinner)
    self.spinner.layer.zPosition = -1
    
    self.spinner.centerXAnchor.constraint(equalTo: self.view.centerXAnchor).isActive = true
    self.spinner.centerYAnchor.constraint(equalTo: self.view.centerYAnchor).isActive = true
    
    self.spinner.startAnimating()
  }
  
  override public func viewDidLoad() {
    self.setupPlayerView()
    if !self.hideSpinner {
      self.setupSpinner()
    }
  }
  
  public convenience init(hideSpinner: Bool = false) {
    self.init()
    self.hideSpinner = hideSpinner
  }
}
