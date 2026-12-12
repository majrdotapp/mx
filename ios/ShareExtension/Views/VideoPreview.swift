import AVFoundation
import Helpers
import SwiftUI

struct VideoPreview: View {
  private var asset: AVURLAsset
  @State private var duration: Double?

  init(url: URL) {
    self.asset = AVURLAsset(url: url)
  }

  var body: some View {
    ZStack {
      VStack {
        Spacer()
        HStack(spacing: 2) {
          Spacer()
          Text(formatTimestamp(duration, placeholder: "00:00"))
            .foregroundStyle(.white)
            .font(.system(size: 16, weight: .bold))
            .opacity(duration == nil ? 0 : 1)
          Image(systemName: "video.fill")
            .foregroundStyle(.white)
        }
      }
    }
    .padding(.horizontal, 6)
    .padding(.vertical, 4)
    .background(
      Thumbnail(url: asset.url)
    )
    .frame(width: 120, height: 120)
    .clipShape(RoundedRectangle(cornerRadius: 16))
    .onAppear {
      Task {
        if let duration = try? await asset.load(.duration) {
          self.duration = duration.seconds
        }
      }
    }
  }
}
