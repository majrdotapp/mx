import UIKit.UIGestureRecognizerSubclass

public class InitialPanGestureRecognizer: UIPanGestureRecognizer {
  public var initialTouchLocation: CGPoint!

  override public func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    super.touchesBegan(touches, with: event)
    initialTouchLocation = touches.first!.location(in: view)
  }
}
