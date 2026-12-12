import UIKit

@MainActor
class SwipeAnimationController: NSObject, UIViewControllerAnimatedTransitioning {
  private let presenting: Bool

  func transitionDuration(
    using transitionContext: UIViewControllerContextTransitioning?
  ) -> TimeInterval {
    return 0.3
  }

  func animatePop(using transitionContext: UIViewControllerContextTransitioning) {
    guard let fromView = transitionContext.view(forKey: .from),
          let toView = transitionContext.view(forKey: .to)
    else { return }

    let container = transitionContext.containerView
    let containerWidth = container.frame.width
    let toViewFinalFrame = fromView.frame

    toView.frame = toView.frame.offsetBy(dx: -containerWidth, dy: 0)
    container.addSubview(toView)

    UIView.animate(
      withDuration: transitionDuration(using: transitionContext),
      animations: {
        fromView.frame = fromView.frame.offsetBy(dx: container.frame.width, dy: 0)
        toView.frame = toViewFinalFrame
      },
      completion: { _ in
        let success = !transitionContext.transitionWasCancelled
        if !success {
          toView.removeFromSuperview()
        }
        transitionContext.completeTransition(success)
      }
    )
  }

  func animatePush(using transitionContext: UIViewControllerContextTransitioning) {
    print("animatePush")
    guard let fromView = transitionContext.view(forKey: .from),
          let toView = transitionContext.view(forKey: .to)
    else {
      print("returning early due to issue getting toView and fromView")
      return
    }

    let container = transitionContext.containerView
    let containerWidth = container.frame.width

    container.addSubview(toView)

    var toViewFinalFrame = toView.frame
    toViewFinalFrame.origin.x = containerWidth
    toView.frame = toViewFinalFrame

    print("animating...")
    UIView.animate(
      withDuration: transitionDuration(using: transitionContext),
      animations: {
        toView.frame = fromView.frame
        fromView.frame = fromView.frame.offsetBy(dx: -container.frame.width, dy: 0)
      },
      completion: { _ in
        let success = !transitionContext.transitionWasCancelled
        print("animation completion handler: \(success)")
        transitionContext.completeTransition(success)
      }
    )
  }

  func animateTransition(using transitionContext: UIViewControllerContextTransitioning) {
    if presenting {
      return animatePush(using: transitionContext)
    } else {
      return animatePop(using: transitionContext)
    }
  }

  init(presenting: Bool) {
    self.presenting = presenting
  }
}
