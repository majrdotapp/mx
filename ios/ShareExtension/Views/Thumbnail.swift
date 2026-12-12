import Alamofire
import QuickLookThumbnailing
import SwiftUI
import UniformTypeIdentifiers

struct Thumbnail: View {
  var url: URL
  var size: CGFloat = 120
  @State private var uiImage = UIImage()

  func loadThumbnail() async {
    let size = CGSize(width: size, height: size)
    let scale = await UIScreen.main.scale
    let generator = QLThumbnailGenerator.shared
    let request = QLThumbnailGenerator.Request(
      fileAt: url,
      size: size,
      scale: scale,
      representationTypes: .all
    )

    if let rep = try? await generator.generateBestRepresentation(for: request) {
      uiImage = rep.uiImage
    }
  }

  var body: some View {
    Image(uiImage: uiImage)
      .resizable()
      .aspectRatio(contentMode: .fill)
      .frame(width: size, height: size)
      .clipShape(RoundedRectangle(cornerRadius: 16))
      .task {
        await loadThumbnail()
      }
  }
}
