import UIKit

/// Slides a page in from the left edge, and back out to the left. The mirror
/// of a normal push, for pages that live to the left of the root.
@MainActor
final class LeadingSlideAnimator: NSObject, UIViewControllerAnimatedTransitioning {
  private let isPresenting: Bool

  init(isPresenting: Bool) {
    self.isPresenting = isPresenting
  }

  func transitionDuration(using transitionContext: UIViewControllerContextTransitioning?) -> TimeInterval {
    UIAccessibility.isReduceMotionEnabled ? 0.2 : 0.35
  }

  func animateTransition(using transitionContext: UIViewControllerContextTransitioning) {
    guard let fromView = transitionContext.view(forKey: .from),
          let toView = transitionContext.view(forKey: .to),
          let toVC = transitionContext.viewController(forKey: .to)
    else {
      transitionContext.completeTransition(false)
      return
    }

    let container = transitionContext.containerView
    let width = container.bounds.width
    let finalFrame = transitionContext.finalFrame(for: toVC)
    let reduceMotion = UIAccessibility.isReduceMotionEnabled

    if isPresenting {
      container.addSubview(toView)
      toView.frame = reduceMotion ? finalFrame : finalFrame.offsetBy(dx: -width, dy: 0)
      toView.alpha = reduceMotion ? 0 : 1
    } else {
      container.insertSubview(toView, belowSubview: fromView)
      toView.frame = reduceMotion ? finalFrame : finalFrame.offsetBy(dx: width * 0.3, dy: 0)
    }

    UIView.animate(
      withDuration: transitionDuration(using: transitionContext),
      delay: 0,
      options: .curveEaseOut,
      animations: {
        if reduceMotion {
          // A cross-fade. Nothing slides.
          if self.isPresenting { toView.alpha = 1 } else { fromView.alpha = 0 }
          toView.frame = finalFrame
          return
        }
        toView.frame = finalFrame
        fromView.frame = fromView.frame.offsetBy(dx: self.isPresenting ? width * 0.3 : -width, dy: 0)
      },
      completion: { _ in
        let finished = !transitionContext.transitionWasCancelled
        fromView.alpha = 1
        if !finished { toView.removeFromSuperview() }
        transitionContext.completeTransition(finished)
      }
    )
  }
}
