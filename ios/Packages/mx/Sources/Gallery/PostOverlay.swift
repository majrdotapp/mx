import MediaPlayers
import Models
import SwiftUI

public extension PostOverlay {
  class ViewModel: ObservableObject {
    @Published var isZooming: Bool

    public init(isZooming: Bool = false) {
      self.isZooming = isZooming
    }
  }
}

public struct PostOverlay: View {
  var post: Post?
  @Environment(\.safeAreaInsets) private var safeAreaInsets
  @ObservedObject var vm: ViewModel
  @ObservedObject var audioManager: AudioManager

  public init(post: Post?, viewModel: ViewModel) {
    self.post = post
    self.vm = viewModel
    self.audioManager = AudioManager.shared
  }

  public var body: some View {
    if let post = post {
      HStack {
        PostTitleCaption(post: post)

        Spacer()

        if case .video = post.mediaType {
          Button(
            action: {
              audioManager.isOverlayMuted.toggle()
            }
          ) {
            Image(systemName: audioManager.isOverlayMuted ? "speaker.slash" : "speaker")
              .foregroundColor(.white)
              .shadow(color: .black, radius: 0.5)
              .frame(width: 30, height: 30)
              .padding(20)
          }
        }
      }
      .padding()
      .padding(.bottom, safeAreaInsets.bottom)
      .background(
        LinearGradient(
          gradient: Gradient(
            colors: [Color(hex: 0x000000, alpha: 0.02), Color(hex: 0x000000, alpha: 0.6)]
          ),
          startPoint: .top,
          endPoint: .bottom
        )
      )
      .opacity(vm.isZooming ? 0 : 1)
      .animation(.easeInOut(duration: 0.25), value: vm.isZooming)
    }
  }
}

#if DEBUG

// struct PostOverlay_Previews: PreviewProvider {
//    static let data = (
//        ModelData(withPreviewData: "moontower")
//            .artist?
//            .songs.first?
//            .gallery.first
//    )!
//
//    static var previews: some View {
//        PostOverlay(post: data)
//    }
// }

#endif
