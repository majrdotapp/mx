import UIKit

/// The app's root navigation. Swipes move between full-screen pages, and the
/// root can stage a page on each side:
///
///     [ leading page ] <- swipe right --  [ root ]  -- swipe left -> [ trailing page ]
///
/// The trailing page (Listen) pushes the usual way, in from the right. The
/// leading page (an artist profile) pushes in from the left, so the screen
/// matches the finger. Each side pops with the opposite swipe.
///
/// In C terms the stack is an array of screens; the two staged slots are
/// pointers to screens built but not yet pushed, so a swipe never waits on
/// construction.
public class FullScreenSwipeNavigationController: UINavigationController {
  public private(set) var panGestureRecognizer: InitialPanGestureRecognizer?
  /// Pushed by a left swipe on the root, in from the right.
  public private(set) var stagedViewController: UIViewController?
  /// Pushed by a right swipe on the root, in from the left.
  public private(set) var stagedLeadingViewController: UIViewController?

  /// Screens that came in from the left. They slide back out to the left and
  /// pop on a left swipe. Weak, so a popped screen leaves nothing behind.
  private let leadingScreens = NSHashTable<UIViewController>.weakObjects()

  public func isLeadingScreen(_ viewController: UIViewController) -> Bool {
    leadingScreens.contains(viewController)
  }

  var resistance: CGFloat = 1.1

  override public func viewDidLoad() {
    super.viewDidLoad()
    delegate = self

    // disable default gesture recognizer
    interactivePopGestureRecognizer?.isEnabled = false

    // and configure custom pan gesture recognizer
    panGestureRecognizer = InitialPanGestureRecognizer(target: self, action: #selector(handlePan(_:)))
    panGestureRecognizer?.delegate = self
    view.addGestureRecognizer(panGestureRecognizer!)
  }

  public func stageViewController(_ viewController: UIViewController) {
    stagedViewController = viewController
  }

  public func removeStagedViewController() {
    stagedViewController = nil
  }

  public func stageLeadingViewController(_ viewController: UIViewController) {
    stagedLeadingViewController = viewController
  }

  public func removeStagedLeadingViewController() {
    stagedLeadingViewController = nil
  }

  /// Pushes `viewController` in from the left. For a tap that opens the same
  /// page the right swipe would.
  public func pushFromLeading(_ viewController: UIViewController, animated: Bool = true) {
    leadingScreens.add(viewController)
    pushViewController(viewController, animated: animated)
  }

  // Navigation used to fire at .began, wired to a UIPercentDrivenInteractiveTransition
  // that was never returned to UIKit (animationControllerFor returns nil), so
  // update/finish/cancel were inert and a few-point swipe irreversibly popped the
  // screen. Decide at .ended instead, once the swipe actually crossed the threshold.
  @objc public func handlePan(_ recognizer: InitialPanGestureRecognizer) {
    guard recognizer.state == .ended,
          let view = recognizer.view
    else { return }

    let translation = recognizer.translation(in: view)
    let velocity = recognizer.velocity(in: view)
    let percent = translation.x / view.bounds.size.width / resistance

    let isOnLeadingScreen = topViewController.map { self.isLeadingScreen($0) } ?? false

    if percent < -0.5 || velocity.x < -500 {
      // Left swipe. On a page that came in from the left, go back.
      if isOnLeadingScreen {
        popViewController(animated: true)
        return
      }

      // only allow pushing if there is something in the staging area
      // and we haven't already pushed something
      guard viewControllers.count == 1,
            let stagedViewController = stagedViewController
      else { return }

      pushViewController(stagedViewController, animated: true)
      removeStagedViewController()
    } else if percent > 0.5 || velocity.x > 500 {
      // Right swipe. On the root, open the leading page.
      if viewControllers.count == 1 {
        guard let staged = stagedLeadingViewController else { return }
        pushFromLeading(staged)
        removeStagedLeadingViewController()
        return
      }

      // A page that came in from the left only leaves to the left.
      guard !isOnLeadingScreen else { return }
      popViewController(animated: true)
    }
  }
}

extension FullScreenSwipeNavigationController: UINavigationControllerDelegate {
  public func navigationController(_ navigationController: UINavigationController, willShow viewController: UIViewController, animated: Bool) {
    // A leading page draws its own back control, pointing the way it left.
    if navigationController.viewControllers.count == 1 || isLeadingScreen(viewController) {
      navigationController.navigationBar.isHidden = true
    } else {
      navigationController.navigationBar.isHidden = false
    }
  }

  public func navigationController(
    _ navigationController: UINavigationController,
    animationControllerFor operation: UINavigationController.Operation,
    from fromVC: UIViewController,
    to toVC: UIViewController
  ) -> UIViewControllerAnimatedTransitioning? {
    // Leading pages slide in from the left and back out to the left. Every
    // other transition keeps UIKit's default.
    if operation == .push, isLeadingScreen(toVC) {
      return LeadingSlideAnimator(isPresenting: true)
    }
    if operation == .pop, isLeadingScreen(fromVC) {
      return LeadingSlideAnimator(isPresenting: false)
    }
    return nil
    // disable interactive animations for now
//    if operation == .push {
//      return SwipeAnimationController(presenting: true)
//    } else {
//      return SwipeAnimationController(presenting: false)
//    }
  }

}

extension FullScreenSwipeNavigationController: UIGestureRecognizerDelegate {
  public func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    // allow simultaneous recognition if panning from the edge of the screen
    if let panGestureRecognizer = gestureRecognizer as? InitialPanGestureRecognizer,
       let location = panGestureRecognizer.initialTouchLocation
    {
      let edge = UIScreen.main.bounds.width * 0.1
      if location.x < edge || location.x > (UIScreen.main.bounds.width - edge) {
        return true
      }
    }
    return false
  }

  public func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    print("gestureRecognizerShouldBegin")
    if let panGestureRecognizer = gestureRecognizer as? InitialPanGestureRecognizer {
      let velocity = panGestureRecognizer.velocity(in: view)
      return abs(velocity.x) > abs(velocity.y)
    }

    return true
  }
}
