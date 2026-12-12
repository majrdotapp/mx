import SwiftUI

public extension View {
  /// Shows `placeholder` behind this view while `shouldShow` is true. Use it
  /// to give a `TextField` a placeholder with its own color or font.
  func placeholder<Content: View>(
    when shouldShow: Bool,
    alignment: Alignment = .leading,
    @ViewBuilder placeholder: () -> Content) -> some View
  {
    ZStack(alignment: alignment) {
      // Opacity, not `if`, so the view keeps its size when the text appears.
      placeholder().opacity(shouldShow ? 1 : 0)
      self
    }
  }
}
