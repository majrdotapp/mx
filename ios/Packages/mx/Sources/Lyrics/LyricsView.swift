import AdaptiveSheet
import Helpers
import Models
import SwiftUI

public struct LyricsView: View {
  @Environment(\.safeAreaInsets) private var safeAreaInsets

  let song: Song
  @State var selectedCommentary: Commentary?
  @State var selectedCommentaryTitle: String?

  func handleShowCommentary(commentary: Commentary, title: String) {
    self.selectedCommentary = commentary
    self.selectedCommentaryTitle = title
  }

  public init(song: Song) {
    self.song = song
  }

  public var body: some View {
    if song.lyrics.isEmpty {
      HubEmptyState("No lyrics yet.")
        .padding(.top, self.safeAreaInsets.top)
    } else {
      lyrics
    }
  }

  private var lyrics: some View {
    VStack(alignment: .center, spacing: 0) {
      ScrollView {
        VStack(alignment: .leading) {
          ForEach(self.song.lyrics) { section in
            LyricSectionView(
              section: section,
              onPlay: self.handleShowCommentary
            )
          }
        }
        .padding(.bottom, 100)
        .clipped()
      }.padding(.top, 20)
    }
    .padding(.top, self.safeAreaInsets.top)
    .adaptiveSheet(
      item: self.$selectedCommentary
    ) { commentary in
      LyricCommentary(commentary: commentary, title: self.selectedCommentaryTitle)
    }
  }
}

#Preview {
  LyricsView(song: .fixture(title: "do aliquip consequat mollit amet"))
}
