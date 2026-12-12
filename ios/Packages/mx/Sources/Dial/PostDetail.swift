import AppCore
import Kingfisher
import Models
import SwiftUI

@MainActor
struct PostDetail: View {
  var appData = AppDataManager.shared

  let post: Post
  @State var isMuted = false

  var body: some View {
    VStack {
      ZStack(alignment: .bottomTrailing) {
        switch post.mediaType {
        case .video(let video):
          if let player = VideoPlayerCache.shared.getPlayer(forItem: video) {
            PostDetailVideo(video: video, player: player)
          }
        case .image(let image):
          VStack {
            Spacer(minLength: 0)
            // Nil-tolerant: a malformed image path renders an empty frame
            // instead of crashing the Dial.
            KFImage(image.url)
              .resizable()
              .aspectRatio(contentMode: image.contentMode)
              .zoomable(minimumScale: 1.0, maximumScale: 5.0)
            Spacer(minLength: 0)
          }
          .frame(width: UIScreen.main.bounds.width, height: UIScreen.main.bounds.height * (3 / 4), alignment: .top)
          .background(.black)
        case .none:
          EmptyView()
        }
      }
      ScrollView {
        HStack(alignment: .top) {
          KFImage(appData.currentArtist?.coverImage?.url)
            // Decode at the rendered 44pt avatar, not full resolution.
            .setProcessor(DownsamplingImageProcessor(size: CGSize(width: 44, height: 44)))
            .scaleFactor(UIScreen.main.scale)
            .cacheOriginalImage()
            .resizable()
            .aspectRatio(contentMode: .fill)
            .frame(width: 44, height: 44)
            .clipShape(Circle())
          VStack(alignment: .leading) {
            Text(appData.currentArtist?.name ?? "")
              .font(.system(size: 17))
              .fontWeight(.heavy)
            Text(post.updatedAt.formatted(with: "'shared on ' MMM d, yyyy") ?? "")
              .font(.system(size: 11))
              .opacity(0.8)

            Text(post.caption)
              .font(.system(size: 16))
              .fontWeight(.regular)
              .padding(.vertical)
          }
          Spacer()
        }

      }.padding(.horizontal)
    }
  }
}

#if DEBUG

// struct PostDetail_Previews: PreviewProvider {
//    static let data = (
//        ModelData(withPreviewData: "moontower")
//            .artist?
//            .songs.first?
//            .gallery[3]
//    )!
//
//    static var previews: some View {
//        PostDetail(post: data)
//    }
// }

#endif
