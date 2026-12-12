import Helpers
import Kingfisher
import Models
import SwiftUI

struct PostPreview: View {
  let post: Post
  @State var isTextVisible = false

  struct PostPreviewSize: CGSizePreferenceKey {
    static var defaultValue: CGSize = .zero
  }

  var body: some View {
    VStack {
      Text("Tap to open")
        .font(.system(size: 12))
        .textCase(.uppercase)
      Text(post.caption)
        .font(.system(size: 16))
        .fontWeight(.regular)
        .lineSpacing(2)
        .lineLimit(8)
        .padding(.vertical)
        .padding(.horizontal, 10)
        .frame(maxWidth: .infinity)
        .opacity(isTextVisible ? 1.0 : 0.0)
        .animation(.linear(duration: 0.2), value: isTextVisible)

      Spacer()

      Divider()
        .overlay(.white)
        .opacity(0.5)
        .padding(.horizontal, 50)

      Text(post.dialDate.formatted(with: "'Updated on' MMM d, yyyy 'at' H:mm"))
        .font(.system(size: 11))
        .foregroundColor(.gray300)
        .padding(.vertical, 2)
    }
    .padding(10)
    .foregroundColor(.white)
    .frame(maxHeight: .infinity)
    .background(
      KFImage(post.video?.poster.url ?? post.image?.url)
        // The card is ~280x320pt and the image is blurred behind text —
        // decoding beyond the card size buys nothing. The original still
        // goes to disk for the full-screen post it opens into.
        .setProcessor(DownsamplingImageProcessor(size: CGSize(width: 320, height: 400)))
        .scaleFactor(UIScreen.main.scale)
        .cacheOriginalImage()
        .resizable()
        .aspectRatio(contentMode: .fill)
        .blur(radius: 2, opaque: true)
        .brightness(-0.2)
        .overlay {
          LinearGradient(
            gradient: Gradient(colors: [
              Color(hex: 0x000000, alpha: 0.0), Color(hex: 0x000000, alpha: 0.8),
            ]), startPoint: .top, endPoint: .bottom
          )
        }
        .onAppear {}
    )
    .clipped()
    .cornerRadius(8)
    .shadow(color: .black.opacity(0.25), radius: 8, x: 0, y: 15)
    .onSizeChanged(PostPreviewSize.self) { size in
      isTextVisible = size.height > 250
    }
  }
}

#Preview {
  PostPreview(post: Post.fixture())
    .frame(width: 276, height: 323)
}
