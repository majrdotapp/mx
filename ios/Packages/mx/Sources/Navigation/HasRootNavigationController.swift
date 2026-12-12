import FullScreenSwipeNavigationController
import ObjectiveC
import SwiftUI
import UIKit

/// A hosting controller whose view reports a zero safe area, so SwiftUI content
/// draws truly edge-to-edge — under the status bar and Dynamic Island — the way
/// the app's full-bleed media views (Listen, Gallery, Dial, Lyrics) expect.
///
/// `.ignoresSafeArea()` alone stopped reaching the very top edge, leaving a
/// white strip along the status bar. Overriding the hosting view's
/// `safeAreaInsets` to `.zero` at the UIKit layer removes that strip at the
/// source, for every pushed view, regardless of what perturbed the inset.
public final class EdgeToEdgeHostingController<Content: View>: UIHostingController<Content> {
  override public func viewDidLoad() {
    super.viewDidLoad()
    zeroSafeAreaInsets(on: view)
  }

  /// Swap the hosting view's class for a runtime subclass whose
  /// `safeAreaInsets` getter returns `.zero`. Public-API runtime work only —
  /// no private symbols — so it is App Store safe.
  private func zeroSafeAreaInsets(on view: UIView) {
    guard let baseClass = object_getClass(view) else { return }
    let subclassName = String(cString: class_getName(baseClass)) + "_EdgeToEdge"

    if let existing = NSClassFromString(subclassName) {
      object_setClass(view, existing)
      return
    }

    subclassName.withCString { namePointer in
      guard let subclass = objc_allocateClassPair(baseClass, namePointer, 0) else { return }
      let selector = #selector(getter: UIView.safeAreaInsets)
      if let method = class_getInstanceMethod(UIView.self, selector) {
        let zeroInsets: @convention(block) (AnyObject) -> UIEdgeInsets = { _ in .zero }
        class_addMethod(
          subclass,
          selector,
          imp_implementationWithBlock(zeroInsets),
          method_getTypeEncoding(method)
        )
      }
      objc_registerClassPair(subclass)
      object_setClass(view, subclass)
    }
  }
}

public protocol HasRootNavigationController {
  var rootVC: FullScreenSwipeNavigationController? { get }
    
  func push<Content: View>(view: Content, backButtonTitle: String, navigationBarTitle: String?, animated: Bool, fullBleed: Bool)
  func setRootNavigation<Content: View>(views: [Content], animated: Bool)
  func pop(animated: Bool)
  func popToRoot(animated: Bool)
  func setNextView<Content: View>(view: Content, backButtonTitle: String, fullBleed: Bool)
  func clearNextView()
  func setLeadingView<Content: View>(view: Content, fullBleed: Bool)
  func clearLeadingView()
  func pushFromLeading<Content: View>(view: Content, fullBleed: Bool)
}

public extension HasRootNavigationController where Self: View {
  // Only full-bleed media views (Listen, Gallery, Dial, Lyrics) want a zero
  // safe area. Ordinary pushed screens (e.g. What's New) keep the system safe
  // area so their content stays clear of the status and navigation bars.
  private func createHostingController<Content: View>(_ view: Content, fullBleed: Bool) -> UIHostingController<Content> {
    if fullBleed {
      return EdgeToEdgeHostingController(rootView: view)
    }
    return UIHostingController(rootView: view)
  }
  
  var rootVC: FullScreenSwipeNavigationController? {
    guard let scene = UIApplication.shared.connectedScenes.first,
          let sceneDelegate = scene as? UIWindowScene,
          let window = sceneDelegate.windows.first(where: { $0.rootViewController is FullScreenSwipeNavigationController }),
          let rootvc = window.rootViewController as? FullScreenSwipeNavigationController
    else {
      print("could not find rootvc")
      return nil
    }
    
    return rootvc
  }
  
  func replace<Content: View>(with view: Content, animated: Bool = false, fullBleed: Bool = true) {
    guard let rootVC = rootVC else { return }
    guard rootVC.viewControllers.isEmpty == false else { return }

    rootVC.popViewController(animated: false)
    rootVC.pushViewController(createHostingController(view, fullBleed: fullBleed), animated: animated)
  }

  func push<Content: View>(view: Content, backButtonTitle: String = "", navigationBarTitle: String? = nil, animated: Bool = true, fullBleed: Bool = false) {
    if let currentViewController = rootVC?.topViewController {
      let backBarButtonItem = UIBarButtonItem(title: backButtonTitle, style: .plain, target: nil, action: nil)
      currentViewController.navigationItem.backBarButtonItem = backBarButtonItem
    }

    let vc = createHostingController(view, fullBleed: fullBleed)

    if let navigationBarTitle = navigationBarTitle {
      vc.navigationItem.title = navigationBarTitle
    }

    rootVC?.pushViewController(vc, animated: animated)
  }

  func setRootNavigation<Content: View>(views: [Content], animated: Bool = true) {
    let controllers = views.compactMap { createHostingController($0, fullBleed: false) }
    rootVC?.setViewControllers(controllers, animated: animated)
  }
    
  func pop(animated: Bool = true) {
    rootVC?.popViewController(animated: animated)
  }
    
  func popToRoot(animated: Bool = true) {
    rootVC?.popToRootViewController(animated: animated)
  }

  func setNextView<Content: View>(view: Content, backButtonTitle: String = "", fullBleed: Bool = false) {
    if let currentViewController = rootVC?.topViewController {
      let backBarButtonItem = UIBarButtonItem(title: backButtonTitle, style: .plain, target: nil, action: nil)
      currentViewController.navigationItem.backBarButtonItem = backBarButtonItem
    }

    let vc = createHostingController(view, fullBleed: fullBleed)
    rootVC?.stageViewController(vc)
  }
  
  func clearNextView() {
    rootVC?.removeStagedViewController()
  }

  /// Stages the page a right swipe on the root opens, in from the left.
  func setLeadingView<Content: View>(view: Content, fullBleed: Bool = true) {
    rootVC?.stageLeadingViewController(createHostingController(view, fullBleed: fullBleed))
  }

  func clearLeadingView() {
    rootVC?.removeStagedLeadingViewController()
  }

  /// Opens a leading page on a tap: the same page, the same direction, as
  /// the right swipe.
  func pushFromLeading<Content: View>(view: Content, fullBleed: Bool = true) {
    rootVC?.pushFromLeading(createHostingController(view, fullBleed: fullBleed))
  }
  
  func pushStagedView(animated: Bool = true) {
    guard let vc = rootVC?.stagedViewController else {
      print("rootVC has no staged view")
      return
    }
    rootVC?.pushViewController(vc, animated: animated)
  }
}
