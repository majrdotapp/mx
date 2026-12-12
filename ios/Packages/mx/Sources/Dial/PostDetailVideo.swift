import AppCore
import MediaPlayers
import Models
import SwiftUI

struct PostDetailVideo: View {
  var video: MXVideo

  @StateObject private var player: VideoPlayer
  @ObservedObject var audioManager: AudioManager

  init(video: MXVideo, player: VideoPlayer) {
    self.video = video
    self.audioManager = AudioManager.shared
    self._player = StateObject(wrappedValue: player)
  }

  var body: some View {
    PlayerViewControllerRepresented(player: player)
      .zoomable(minimumScale: 1.0, maximumScale: 5.0)
      .frame(width: UIScreen.main.bounds.width, height: UIScreen.main.bounds.height * (3 / 4), alignment: .top)
      .background(.black)
      .overlay(alignment: .bottomTrailing, content: {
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
      })
      .onAppear {
        player.play()
      }
      .onDisappear {
        player.pause()
      }
  }
}

// struct PostDetailVideo_Previews: PreviewProvider {
//    static var previews: some View {
//        PostDetailVideo()
//    }
// }
