import Models
import SwiftUI

struct TrackFormView: View {
  @Binding var input: Track.Input
  var artist: Artist?
  var sellingTerms: SellingTerms?
  var isUSStorefront: Bool

  var body: some View {
    Form {
      Section(content: {
        LabeledContent(content: {
          Text(input.filename)
            .multilineTextAlignment(.trailing)
        }, label: {
          Text("Filename")
        })
        LabeledContent(content: {
          TextField("Friendly title shown in the app", text: $input.title)
            .multilineTextAlignment(.trailing)
        }, label: {
          Text("Track title")
        })

        Picker("Type", selection: $input.trackType) {
          Text("Voice Memo").tag(Track.TrackType.voiceMemo)
          Text("Lyric Commentary").tag(Track.TrackType.commentary)
          Text("Track").tag(Track.TrackType.master)
        }
        .pickerStyle(.navigationLink)
      })

      Section {
        TextField("Caption", text: $input.caption, axis: .vertical)
          .lineLimit(3 ... 5)
      }

      if let artist {
        SellSection(
          price: $input.price,
          artist: artist,
          terms: sellingTerms,
          isUSStorefront: isUSStorefront
        )
      }
    }
    .navigationTitle("\(input.title.count > 0 ? input.title : input.filename)")
  }
}
