import Helpers
import Models
import SwiftUI

public struct DialView: View {
  @StateObject private var vm: ViewModel
  var posts: [Post]

  public init(posts: [Post]) {
    self.posts = posts
    self._vm = StateObject(wrappedValue: ViewModel(posts: posts))
  }

  public var body: some View {
    VStack {
      ZStack(alignment: .bottom) {
        if vm.posts.count > 0 {
          Knob(vm: vm)
            .offset(x: -40, y: -140)
            .clipped()
            .ignoresSafeArea()
          Spacer()
          Posts(vm: vm)
            .offset(y: 20)
        } else {
          HubEmptyState("No photos yet.")
        }
      }
    }

    .onChange(of: posts) { newValue in
      vm.setPosts(newValue)
    }
  }
}

#Preview {
  var posts: [Post] = []

  for i in 0 ..< 100 {
    posts.append(Post.fixture(takenAt: Date().addingTimeInterval(-86400 * Double(i * 2))))
  }

  return DialView(
    posts: posts
  )
}
