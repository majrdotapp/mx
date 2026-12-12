//import AppCore
import Helpers
import MediaPlayers
import Models
import SwiftUI

struct CommentaryPlayer: View {
  let waveformWidth: CGFloat
  var onPlay: ((AudioPlayer) -> Void)?
  var onPause: ((AudioPlayer) -> Void)?
  @ObservedObject var player: AudioPlayer

  init(player: AudioPlayer, onPlay: ((AudioPlayer) -> Void)? = nil, onPause: ((AudioPlayer) -> Void)? = nil) {
    self.waveformWidth = 220.0
    self.player = player
    self.onPlay = onPlay
    self.onPause = onPause
  }

  var body: some View {
    HStack {
      Button(action: {
        if player.isPlaying {
          player.pause()
          onPause?(player)
        } else {
          player.play()
          onPlay?(player)
        }
      }) {
          Image(player.isPlaying ? "PauseCircle" : "PlayCircle")
              .resizable()
              .foregroundColor(.primary)
              .frame(width: 50, height: 50)
      }
      ZStack {
        Image("WaveformEmpty")
          .frame(width: waveformWidth)
        Image("WaveformFilled")
          .frame(width: waveformWidth)
          .clipShape(
            Rectangle()
              .size(width: waveformWidth * player.scrubberPosition, height: 100)
          )
      }
      Text("\(player.formatTimestamp(player.timeRemaining))")
        .font(.mono(13))
        .foregroundColor(.primary)
    }
    .onDisappear {
      player.pause()
      // The overlay mute snapshot/restore lives in LyricCommentary — one
      // snapshot per sheet, not one per audio row.
    }
  }
}

#if DEBUG

// struct CommentaryPlayer_Previews: PreviewProvider {
//    static let modelData = ModelData.init(withPreviewData: "moontower")
//
//    static var previews: some View {
//        CommentaryPlayer(
//            audio: modelData.artist!.songs.first!.lyrics.commentary.first!.audio.first!
//        )
//    }
// }
#endif
