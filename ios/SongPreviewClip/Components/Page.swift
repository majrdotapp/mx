import SwiftUI

struct Page<Content: View>: View {
  @ViewBuilder var content: () -> Content

  var body: some View {
    content()
      .frame(width: UIScreen.main.bounds.width, height: UIScreen.main.bounds.height)
  }
}
