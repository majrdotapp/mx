import SwiftUI

struct PagingScrollView<Content: View>: View {
  var content: () -> Content

  init(@ViewBuilder content: @escaping () -> Content) {
    self.content = content
  }

  // Native paging, not SwiftUIIntrospect: the introspect closure only ran on
  // the OS versions listed in its `on:` parameter, so the iOS 18 deployment
  // target silently turned this into a plain scroll view — and every future
  // OS bump would break it again. Each Page is exactly one viewport tall, so
  // paging by container size snaps page-per-screen.
  var body: some View {
    ScrollView {
      LazyVStack(spacing: 0) {
        content()
      }
    }
    .scrollTargetBehavior(.paging)
    .scrollIndicators(.hidden)
    .scrollBounceBehavior(.basedOnSize)
  }
}

struct PagingScrollView_Previews: PreviewProvider {
  static var previews: some View {
    PagingScrollView {}
  }
}
