import MediaPlayers
import Models
import SwiftUI

struct LyricCommentary: View {
  var commentary: Commentary
  var title: String?
  @State var players: [UUID: AudioPlayer]
  @State private var initialOverlayMuteState = false

  init(commentary: Commentary, title: String? = nil) {
    self.commentary = commentary
    self.title = title
    self._players = State(
      wrappedValue: commentary.audio.reduce(into: [:]) { players, audio in
        players[audio.id] = AudioPlayer(url: audio.url!)
      }
    )
  }

  func handlePlay(player: AudioPlayer) {
    print("handlePlayer: \(player.id)")
    for (id, p) in self.players {
      if player !== p {
        p.pause()
      }
    }
  }

  var body: some View {
    VStack(spacing: 20) {
      if self.title != nil {
        Text(self.title!)
          .font(.system(size: 26, weight: .bold))
          .foregroundColor(.init(hex: 0x475569))
          .lineLimit(1)
          .frame(maxWidth: .infinity)
      }

      Text(self.commentary.text)
        .font(.system(size: 15))
        .foregroundColor(.gray600)
        .multilineTextAlignment(.center)
        .lineSpacing(6)

      ForEach(self.commentary.audio) { audio in
        if let player = players[audio.id] {
          Spacer()
          CommentaryPlayer(player: player, onPlay: self.handlePlay)
        }
      }
      Spacer()
    }.padding(20)
      .onAppear {
        // One snapshot for the whole sheet: each CommentaryPlayer row taking
        // its own would capture the false the first row just forced, and the
        // rows' disappearance order would decide the final global state.
        initialOverlayMuteState = AudioManager.shared.isOverlayMuted
        // lyric commentary audio plays as an overlay, but it is never muted.
        AudioManager.shared.isOverlayMuted = false
      }
      .onDisappear {
        AudioManager.shared.isOverlayMuted = initialOverlayMuteState
      }
  }
}

#if DEBUG

// struct LyricCommentary_Previews: PreviewProvider {
//    static let modelData = ModelData.init(withPreviewData: "moontower")
//
//    static var previews: some View {
//        LyricCommentary(
//            commentary: modelData.artist!.songs.first!.lyrics.commentary.first!
//        )
//    }
// }
#endif
