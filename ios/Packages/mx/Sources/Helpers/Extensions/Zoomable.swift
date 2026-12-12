import SwiftUI
import UIKit

public struct Zoomable: ViewModifier {
  var minimumScale: CGFloat
  var maximumScale: CGFloat
  @Binding var isZooming: Bool
  
  public func body(content: Content) -> some View {
    ZoomableScrollView(minimumScale: minimumScale, maximumScale: maximumScale, isZooming: $isZooming) {
      content
    }
  }
}

public extension View {
  func zoomable(minimumScale: CGFloat = 0.6, maximumScale: CGFloat = 5.0, isZooming: Binding<Bool> = .constant(false)) -> some View {
    modifier(Zoomable(minimumScale: minimumScale, maximumScale: maximumScale, isZooming: isZooming))
  }
}

public struct ZoomableScrollView<Content: View>: UIViewRepresentable {
  @Binding var isZooming: Bool
  private var content: Content
  var minimumScale: CGFloat
  var maximumScale: CGFloat
  
  init(minimumScale: CGFloat, maximumScale: CGFloat, isZooming: Binding<Bool>, @ViewBuilder content: () -> Content) {
    self.minimumScale = minimumScale
    self.maximumScale = maximumScale
    self._isZooming = isZooming
    self.content = content()
  }
  
  public func makeUIView(context: Context) -> UIScrollView {
    // set up the UIScrollView
    let scrollView = UIScrollView()
    scrollView.delegate = context.coordinator
    scrollView.minimumZoomScale = minimumScale
    scrollView.maximumZoomScale = maximumScale
    scrollView.bouncesZoom = false
    scrollView.backgroundColor = .clear
    scrollView.contentInsetAdjustmentBehavior = .never
    
    // create a UIHostingController to hold our SwiftUI content
    let hostedView = context.coordinator.hostingController.view!
    hostedView.translatesAutoresizingMaskIntoConstraints = true
    hostedView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    hostedView.frame = scrollView.bounds
    scrollView.addSubview(hostedView)
    hostedView.backgroundColor = .clear
    
    return scrollView
  }
  
  public func makeCoordinator() -> Coordinator {
    return Coordinator(parent: self, hostingController: UIHostingController(rootView: content))
  }
  
  public func updateUIView(_ uiView: UIScrollView, context: Context) {
    // update the hosting controller's SwiftUI content
    context.coordinator.hostingController.rootView = content
    assert(context.coordinator.hostingController.view.superview == uiView)
  }
  
  // MARK: - Coordinator
  
  public class Coordinator: NSObject, UIScrollViewDelegate {
    public var parent: ZoomableScrollView
    public var hostingController: UIHostingController<Content>
    
    public init(parent: ZoomableScrollView, hostingController: UIHostingController<Content>) {
      self.parent = parent
      self.hostingController = hostingController
    }
    
    public func viewForZooming(in scrollView: UIScrollView) -> UIView? {
      return hostingController.view
    }
    
    public func scrollViewDidZoom(_ scrollView: UIScrollView) {
      let offsetX = max((scrollView.bounds.width - scrollView.contentSize.width) * 0.5, 0)
      let offsetY = max((scrollView.bounds.height - scrollView.contentSize.height) * 0.5, 0)
      scrollView.contentInset = UIEdgeInsets(top: offsetY, left: offsetX, bottom: 0, right: 0)
      parent.isZooming = true
    }
    
    public func scrollViewDidEndZooming(_ scrollView: UIScrollView, with view: UIView?, atScale scale: CGFloat) {
      scrollView.setZoomScale(1.0, animated: true)
      parent.isZooming = false
    }
  }
}
