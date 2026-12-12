import AppCore
import AVFoundation
import MediaPlayers
import Models
import SwiftUI
import UIKit

class VideoCell: UICollectionViewCell {
  var minimumScale: CGFloat = 0.6
  var maximumScale: CGFloat = 5.0
  
  var scrollView: UIScrollView = .init()
  var playerViewController = PlayerViewController()
  var postOverlayViewModel = PostOverlay.ViewModel()
  var overlayHostingController: UIHostingController<PostOverlay>!
  
  var post: Post? {
    didSet {
      if let post = post {
        overlayHostingController.rootView = PostOverlay(
          post: post,
          viewModel: postOverlayViewModel
        )
        overlayHostingController.view.invalidateIntrinsicContentSize()
      }
    }
  }
  
  weak var player: VideoPlayer? {
    didSet {
      playerViewController.player = player
    }
  }
  
  func setupZoom(frame: CGRect) {
    scrollView.delegate = self
    scrollView.minimumZoomScale = minimumScale
    scrollView.maximumZoomScale = maximumScale
    scrollView.bouncesZoom = false
    scrollView.backgroundColor = .clear
    scrollView.frame = CGRect(x: 0, y: 0, width: frame.width, height: frame.height)
    
    playerViewController.view.frame = scrollView.bounds
    scrollView.addSubview(playerViewController.view)
  }
  
  func setupOverlay(frame: CGRect) {
    overlayHostingController = UIHostingController(
      rootView: PostOverlay(
        post: nil,
        viewModel: postOverlayViewModel
      )
    )
    
    overlayHostingController.view.backgroundColor = .clear
  }
  
  override init(frame: CGRect) {
    super.init(frame: frame)
    
    setupOverlay(frame: frame)
    setupZoom(frame: frame)
    
    self.insetsLayoutMarginsFromSafeArea = false
    contentView.insetsLayoutMarginsFromSafeArea = false
    
    contentView.addSubview(scrollView)
    contentView.addSubview(overlayHostingController.view)
    
    overlayHostingController.view.translatesAutoresizingMaskIntoConstraints = false
    NSLayoutConstraint.activate([
      overlayHostingController.view.leadingAnchor.constraint(equalTo: contentView.leadingAnchor),
      overlayHostingController.view.trailingAnchor.constraint(equalTo: contentView.trailingAnchor),
      overlayHostingController.view.bottomAnchor.constraint(equalTo: contentView.bottomAnchor)
    ])
  }
  
  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("Interface Builder is not supported!")
  }
  
  override func prepareForReuse() {
    super.prepareForReuse()
    
    playerViewController.player = nil
    post = nil
    postOverlayViewModel = PostOverlay.ViewModel()
    overlayHostingController.rootView = PostOverlay(
      post: nil,
      viewModel: postOverlayViewModel
    )
  }
}

extension VideoCell: UIScrollViewDelegate {
  func viewForZooming(in scrollView: UIScrollView) -> UIView? {
    return playerViewController.view
  }
  
  func scrollViewDidZoom(_ scrollView: UIScrollView) {
    let offsetX = max((scrollView.bounds.width - scrollView.contentSize.width) * 0.5, 0)
    let offsetY = max((scrollView.bounds.height - scrollView.contentSize.height) * 0.5, 0)
    scrollView.contentInset = UIEdgeInsets(top: offsetY, left: offsetX, bottom: 0, right: 0)
    
    postOverlayViewModel.isZooming = true
  }
  
  func scrollViewDidEndZooming(_ scrollView: UIScrollView, with view: UIView?, atScale scale: CGFloat) {
    scrollView.setZoomScale(1.0, animated: true)
    
    postOverlayViewModel.isZooming = false
  }
}
