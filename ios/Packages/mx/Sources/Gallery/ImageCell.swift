import AVFoundation
import Kingfisher
import Models
import SwiftUI
import UIKit

class ImageCell: UICollectionViewCell {
  var minimumScale: CGFloat = 0.6
  var maximumScale: CGFloat = 5.0
  
  var scrollView: UIScrollView = .init()
  var imageView: UIImageView = .init()
  var postOverlayViewModel = PostOverlay.ViewModel()
  var overlayHostingController: UIHostingController<PostOverlay>!

  var post: Post? {
    didSet {
      if let post = post,
         let image = post.image
      {
        imageView.kf.indicatorType = .activity
        (imageView.kf.indicator?.view as? UIActivityIndicatorView)?.color = .white
        (imageView.kf.indicator?.view as? UIActivityIndicatorView)?.style = .large
        imageView.kf.setImage(with: image.url)
        
        imageView.contentMode = image.contentMode == .fill ? .scaleAspectFill : .scaleAspectFit
        overlayHostingController.rootView = PostOverlay(
          post: post,
          viewModel: postOverlayViewModel
        )
        overlayHostingController.view.invalidateIntrinsicContentSize()
      }
    }
  }
  
  func setupZoom(frame: CGRect) {
    scrollView.delegate = self
    scrollView.minimumZoomScale = minimumScale
    scrollView.maximumZoomScale = maximumScale
    scrollView.bouncesZoom = false
    scrollView.backgroundColor = .clear
    scrollView.frame = CGRect(x: 0, y: 0, width: frame.width, height: frame.height)
    
    imageView.frame = scrollView.bounds
    scrollView.addSubview(imageView)
    imageView.backgroundColor = .clear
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
    
    post = nil
    imageView.image = nil
    imageView.contentMode = .scaleAspectFit
    postOverlayViewModel = PostOverlay.ViewModel()
    overlayHostingController.rootView = PostOverlay(
      post: nil,
      viewModel: postOverlayViewModel
    )
  }
}

extension ImageCell: UIScrollViewDelegate {
  func viewForZooming(in scrollView: UIScrollView) -> UIView? {
    return imageView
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
