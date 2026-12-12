import Carousel
import Helpers
import SwiftUI

import Kingfisher

struct Posts: View {
  @ObservedObject var vm: DialView.ViewModel
  @State private var showDetails = false

  var body: some View {
    CarouselCollectionView(
      items: vm.posts,
      currentIndex: $vm.currentPostIndex,
      prefetchItem: { _ in
        // TODO: prefetch posts
      },
      cellWidth: 295,
      cellHeight: 185,
      spacing: 20,
      zoomFactor: 1.6
    ) { post in
      PostPreview(post: post)
    }
    .ignoresSafeArea()
    .frame(maxHeight: 350)
    .simultaneousGesture(
      TapGesture()
        .onEnded {
          showDetails.toggle()
        }
    )
    .sheet(isPresented: $showDetails) {
      // Bounds-checked: the index and the posts array update independently
      // during a refresh, and a stale index must not crash the sheet.
      if let post = vm.posts[safe: vm.currentPostIndex] {
        PostDetail(post: post)
      }
    }
    .onChange(of: vm.currentPostIndex) { idx in
      if !vm.isDialRotating {
        vm.rotateDial(toIndex: idx)
      }
    }
  }
}

// struct Cards_Previews: PreviewProvider {
//    static var previews: some View {
//        Posts(posts: [], currentPostIndex: .constant(1))
//    }
// }
