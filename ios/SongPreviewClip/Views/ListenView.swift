import Configuration
import Helpers
import Kingfisher
import SwiftUI

struct ListenView: View {
  @EnvironmentObject var viewModel: SongPreviewViewModel

  init() {
    print("SongPreview onInit")
  }

  var body: some View {
    ZStack {
      VStack {
        if viewModel.isLoading {
          // The brand's "working": a hub winding fast.
          // HubView hides itself from VoiceOver as decoration. The wrapper
          // is the element VoiceOver reads.
          HubView(period: Tape.windPeriod)
            .frame(width: 44, height: 44)
            .accessibilityElement()
            .accessibilityLabel("Loading")
            .accessibilityAddTraits(.updatesFrequently)
        } else {
          if let artist = viewModel.artist,
             let song = viewModel.song
          {
            Spacer()

            Button(
              action: {
                if viewModel.isPlaying {
                  viewModel.pause()
                } else {
                  viewModel.play()
                }
              },
              label: {
                DeckKey(isPlaying: viewModel.isPlaying)
              })
              .buttonStyle(.plain)
              .accessibilityLabel(viewModel.isPlaying ? "Pause" : "Play")

            // Two hubs, turning only while the preview plays, at the Splash's
            // speeds. Still when paused.
            HStack(spacing: 6) {
              HubView(period: viewModel.isPlaying ? 3.6 : nil)
              HubView(period: viewModel.isPlaying ? 2.6 : nil)
            }
            .frame(width: 64, height: 28)
            .opacity(viewModel.isPlaying ? 1 : 0.5)
            .padding(.top, 20)

            VStack {
              Text(artist.name)
                .font(.system(size: 64, weight: .bold))
                .foregroundColor(.white)
                .shadow(color: .black, radius: 0.5)
                .scaledToFit()
                .lineLimit(1)
                .minimumScaleFactor(0.01)

              Text(song.title)
                .font(.system(size: 22, weight: .bold))
                .foregroundColor(.white)
                .shadow(color: .black, radius: 0.5)
                .scaledToFit()
                .lineLimit(1)
                .minimumScaleFactor(0.01)
            }.padding(.top, 40)

            Text("Last updated on \(viewModel.lastUpdated)")
              .font(.system(size: 16))
              .foregroundColor(.white)
              .shadow(color: .black, radius: 0.5)
              .opacity(0.8)
              .padding(.top, 22)
          } else {
            // No invocation content resolved — the store overlay is up;
            // don't leave a bare black void behind it.
            VStack(spacing: 20) {
              HubView()
                .frame(width: 56, height: 56)
              Text(ProductInfo.displayName)
                .font(.system(size: 64, weight: .bold))
                .foregroundColor(.white)
            }
          }
        }
      }.padding()

      if !viewModel.isLoading {
        PurchaseButton(song: viewModel.song)
          .frame(alignment: .center)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .ignoresSafeArea()
    .onAppear {
      print("SongPreview onAppear")
    }
    .onDisappear {
      print("SongPreview onDisappear")
    }
    .background {
      if let coverURL = viewModel.artist?.coverImage?.url {
        KFImage(coverURL)
          // Full-screen but not zoomable — the screen size is all the App
          // Clip ever renders.
          .setProcessor(DownsamplingImageProcessor(size: UIScreen.main.bounds.size))
          .scaleFactor(UIScreen.main.scale)
          .cacheOriginalImage()
          .resizable()
          .scaledToFill()
      }
    }
  }
}

/// The clip's play/pause control, the same deck key as the app's Listen
/// screen: glass with a white play glyph when paused, solid teal with a black
/// pause glyph when playing. The fill shows the state.
private struct DeckKey: View {
  let isPlaying: Bool

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 26, style: .continuous)
    Image(systemName: isPlaying ? "pause.fill" : "play.fill")
      .font(.system(size: 30, weight: .semibold))
      .foregroundColor(isPlaying ? .black : .white)
      .frame(width: 88, height: 88)
      .background(shape.fill(isPlaying ? Color.mxAccent : Color.white.opacity(0.14)))
      .contentShape(shape)
      .animation(.easeInOut(duration: 0.2), value: isPlaying)
  }
}

struct ListenView_Previews: PreviewProvider {
  static var previews: some View {
    ListenView()
  }
}
