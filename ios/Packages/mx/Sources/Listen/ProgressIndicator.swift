import Haptics
import Helpers
import SwiftUI

/// The song title as a tape counter: a bright copy of the title fills in over a
/// faint one as the song plays, over a teal band that runs from the start to the
/// playhead. Drag anywhere along it to seek.
struct ProgressIndicator: View {
  private let knobWidth: Double = 100
  private var titleFontSize: CGFloat { ScreenMetrics.isCompactHeight ? 30 : 36 }
  var songTitle: String

  var currentProgress: Double
  /// Position set from outside this view, e.g. while a reel is turned. Shown
  /// in place of `currentProgress` so the title follows the reel.
  var scrubProgress: Double?
  var duration: Double?
  var onScrubChanged: (Double?) -> Void = { _ in }
  var onSeek: (Double) -> Void
  var onStep: (Int) -> Void = { _ in }

  @State private var width: Double = .zero
  @State private var dragX: Double = .zero
  @State private var isScrubbing = false
  @State private var lastScrubSeconds: Double?

  @GestureState var dragActive = false

  struct SongTitleViewSize: CGSizePreferenceKey {
    static var defaultValue: CGSize = .zero
  }

  var pos: Double {
    if isScrubbing {
      return dragX
    } else if let scrubProgress {
      return width * scrubProgress
    } else {
      return width * currentProgress
    }
  }

  private var title: some View {
    Text(songTitle.uppercased())
      .font(.system(size: titleFontSize, weight: .light))
      .kerning(-1.5)
      .scaledToFit()
      .lineLimit(1)
      .minimumScaleFactor(0.75)
  }

  var body: some View {
    HStack {
      ZStack(alignment: .leading) {
        // The band: brighter toward the playhead, so the played part reads by
        // area, not only by the thin strokes of the letters over it.
        RoundedRectangle(cornerRadius: 6, style: .continuous)
          .fill(
            LinearGradient(
              colors: [Color.mxAccent.opacity(0.12), Color.mxAccent.opacity(0.38)],
              startPoint: .leading,
              endPoint: .trailing
            )
          )
          .frame(width: max(pos, 0))

        title
          .opacity(0.25)
          .onSizeChanged(SongTitleViewSize.self) { size in
            width = size.width
          }

        title
          .clipShape(
            Rectangle()
              .size(width: pos, height: 1000)
          )

        Rectangle()
          .foregroundColor(.clear)
          .overlay(
            Rectangle()
              .fill(Color.mxAccent)
              .frame(width: 2, height: 50)
          )
          .frame(width: knobWidth, height: 50)
          .contentShape(Rectangle())
          .offset(x: pos - knobWidth / 2)
          .gesture(
            DragGesture(coordinateSpace: .named("progressTrack"))
              .updating($dragActive) { _, dragActive, _ in
                dragActive = true
              }
              .onChanged { gesture in
                // The finger's absolute position in the track, so the user can
                // scrub backward as well as forward.
                dragX = max(0, min(width, gesture.location.x))
                guard width > 0 else { return }
                onScrubChanged(dragX / width)
                // The same detents the reels give, so both scrubbers feel alike.
                if let duration, duration.isFinite {
                  let seconds = dragX / width * duration
                  if let last = lastScrubSeconds,
                     let detent = Tape.detentCrossed(from: last, to: seconds)
                  {
                    Haptics.shared.tick(intensity: detent.isMajor ? 0.9 : 0.4, sharpness: detent.isMajor ? 0.8 : 0.4)
                  }
                  lastScrubSeconds = seconds
                }
              }
              .onEnded { _ in
                guard width > 0 else { return }
                onSeek(dragX / width)
              }
          )
          .onChange(of: dragActive) { newValue in
            if newValue == true {
              isScrubbing = true
            } else {
              // this task avoids a jitter in the ui.
              // gives the player enough time to seek before ending the gesture and
              // giving up control of the progress / position
              Task {
                try? await Task.sleep(nanoseconds: 250_000_000) // 0.25 second
                isScrubbing = false
                lastScrubSeconds = nil
                onScrubChanged(nil)
              }
            }
          }
      }
      .coordinateSpace(name: "progressTrack")
    }
    // One adjustable element for VoiceOver: swipe up or down to move 15 seconds.
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(songTitle), position")
    .accessibilityValue(Tape.spoken((duration ?? 0) * currentProgress, of: duration))
    .accessibilityAdjustableAction { direction in
      switch direction {
      case .increment: onStep(1)
      case .decrement: onStep(-1)
      @unknown default: break
      }
    }
  }
}

#Preview {
  ZStack {
    Color.black.opacity(0.25)
    ProgressIndicator(
      songTitle: "Wherever you are",
      currentProgress: 0.75,
      duration: 221,
      onSeek: { _ in }
    )
  }.ignoresSafeArea()
}
