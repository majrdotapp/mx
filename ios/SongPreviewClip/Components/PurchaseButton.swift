import Configuration
import Helpers
import Models
import SwiftUI

struct PurchaseButton: View {
  @EnvironmentObject var viewModel: SongPreviewViewModel

  var song: Song?

  var body: some View {
    Button {
      // App Clips cannot open other apps by URL scheme, so the old
      // itms-apps:// open was a silent no-op. SKOverlay is the supported
      // install path; the overlay itself is attached in SongPreviewClipApp.
      viewModel.isShowingSKOverlay = true
    } label: {
      Text("Get \(song?.title ?? ProductInfo.displayName)")
        .foregroundStyle(.black)
    }.buttonStyle(.borderedProminent)
      // The fixed brand teal, not the appearance-dependent AccentColor, so the
      // black label keeps its contrast in light mode too.
      .tint(.mxAccent)
      .cornerRadius(16)
  }
}

struct PurchaseButton_Previews: PreviewProvider {
  // No environmentObject: the view model is only read inside the tap action,
  // which a preview render never runs.
  static var previews: some View {
    PurchaseButton()
  }
}
