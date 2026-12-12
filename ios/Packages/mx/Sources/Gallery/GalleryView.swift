import Models
import SwiftUI

public struct GalleryView: UIViewControllerRepresentable {
  public var posts: [Post]
  public var currentPostID: UUID? = nil
  
  public init(posts: [Post], currentPostID: UUID? = nil) {
    self.posts = posts
    self.currentPostID = currentPostID
  }
  
  public func makeUIViewController(context: Context) -> GalleryViewController {
    print("GalleryView makeUIViewController")
    let vc = GalleryViewController()
    vc.posts = posts
    
    prefetchAndScrollTo(vc, postID: currentPostID)
    
    return vc
  }
  
  public func updateUIViewController(_ vc: GalleryViewController, context: Context) {
    if vc.posts != posts {
      print("GalleryView updateUIViewController")
      vc.posts = posts
      vc.collectionView?.reloadData()
      
      prefetchAndScrollTo(vc, postID: currentPostID)
    }
  }
  
  private func prefetchAndScrollTo(_ vc: GalleryViewController, postID: UUID?) {
    if let postID = postID,
       let index = vc.scrollToPost(withID: postID)
    {
      // prefetch the next and previous posts
      vc.prefetch(itemsAtIndices: [index, max(index - 1, 0), min(index + 1, posts.count - 1)])
    } else {
      vc.scrollToMiddle(atIndex: 0)
      // prefetch the next and previous posts
      vc.prefetch(itemsAtIndices: [0, posts.count - 1, 1])
    }
  }
}
