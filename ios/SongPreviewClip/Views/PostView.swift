import Kingfisher
import MediaPlayers
import Models
import SwiftUI

struct PostView: View {
  @EnvironmentObject var viewModel: SongPreviewViewModel
  var videoPlayer: VideoPlayer? = nil

  var post: Post

  func prefetch(post: Post) {
    if let url = post.image?.url {
      let prefetcher = ImagePrefetcher(urls: [url]) { _, _, completedResources in
        print("These resources are prefetched: \(completedResources)")
      }

      prefetcher.start()
    }
  }

  init(post: Post) {
    print("PostView init")

    self.post = post

    if let video = post.video,
       let videoURL = video.url
    {
      videoPlayer = VideoPlayer(url: videoURL, contentMode: video.contentMode)
    }

    prefetch(post: post)
  }

  var body: some View {
    VStack {
      Spacer()
      HStack {
        Spacer()
        PurchaseButton(song: viewModel.song)
        Spacer()
      }

      Spacer()
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background {
      if let image = post.image,
         let url = image.url
      {
        KFImage(url)
          // Full-screen but not zoomable — the screen size is all the App
          // Clip ever renders.
          .setProcessor(DownsamplingImageProcessor(size: UIScreen.main.bounds.size))
          .scaleFactor(UIScreen.main.scale)
          .cacheOriginalImage()
          .resizable()
          .aspectRatio(contentMode: image.contentMode)
      } else if let videoPlayer = videoPlayer {
        PlayerViewControllerRepresented(player: videoPlayer)
      }
    }
    .onAppear {
      videoPlayer?.play()
    }
    .onDisappear {
      videoPlayer?.pause()
    }
  }
}
