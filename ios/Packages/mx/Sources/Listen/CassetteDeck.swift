import Haptics
import Helpers
import SwiftUI

/// The transport on Listen: two reels with a deck key between them.
///
/// The reels are the tape. They turn while audio plays, their packs grow and
/// shrink with position, and turning either one by hand scrubs. The deck key
/// is the one play/pause control. Taps on a reel do nothing, so there is only
/// one place to press Play.
struct CassetteDeck: View {
  var progress: Double
  var position: Double
  var duration: Double
  var isPlaying: Bool
  var isWaiting: Bool
  var onTogglePlay: () -> Void
  var onScrub: (Double) -> Void
  var onScrubEnd: (Double) -> Void

  private var reelSide: CGFloat { ScreenMetrics.isCompactHeight ? 84 : 112 }

  var body: some View {
    let packs = Tape.packs(progress: progress)
    let periods = Tape.periods(progress: progress)

    HStack(spacing: 0) {
      reel(fill: packs.supply, playingPeriod: periods.supply)
      Spacer(minLength: 12)
      DeckKey(isPlaying: isPlaying, isWaiting: isWaiting, action: onTogglePlay)
      Spacer(minLength: 12)
      reel(fill: packs.takeUp, playingPeriod: periods.takeUp)
    }
  }

  private func reel(fill: Double, playingPeriod: Double) -> some View {
    Reel(
      side: reelSide,
      packFill: fill,
      period: isWaiting ? Tape.windPeriod : (isPlaying ? playingPeriod : nil),
      position: position,
      duration: duration,
      onScrub: onScrub,
      onScrubEnd: onScrubEnd
    )
  }
}

/// One reel: the hub on its pack of tape.
///
/// The angle has two sources. While audio plays it advances with the clock
/// (`TimelineView`); while a finger turns it, it follows the finger. Both write
/// the same `baseAngle`, and every change of source first freezes the angle
/// where it is, so the hub never jumps. In C terms: `baseAngle` and `baseDate`
/// are a saved register, and `angle(at:)` extrapolates from it.
struct Reel: View {
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var side: CGFloat
  var packFill: Double
  /// Seconds per turn while playing or winding, nil while stopped.
  var period: Double?
  var position: Double
  var duration: Double
  var onScrub: (Double) -> Void
  var onScrubEnd: (Double) -> Void

  @State private var baseAngle: Double = 0
  @State private var baseDate = Date()
  // The period angle(at:) extrapolates with. Kept apart from `period` so a
  // change can freeze the angle using the period that was actually running.
  @State private var runningPeriod: Double?
  @State private var drag: Drag?

  private struct Drag {
    var lastFinger: Double
    var turned: Double = 0
    var startAngle: Double
    var startPosition: Double
    var lastPosition: Double
  }

  private var hubSide: CGFloat { side * 0.71 }

  private var isTurning: Bool {
    runningPeriod != nil && !reduceMotion && drag == nil
  }

  var body: some View {
    TimelineView(.animation(paused: !isTurning)) { context in
      ZStack {
        // The pack: tape wound on the hub, from bare hub to full reel.
        Circle()
          .fill(Color(hex: 0x3B302A))
          .overlay(Circle().strokeBorder(.white.opacity(0.06), lineWidth: 1))
          .frame(width: packDiameter, height: packDiameter)

        Image.hub
          .resizable()
          .scaledToFit()
          .frame(width: hubSide, height: hubSide)
          .rotationEffect(.degrees(angle(at: context.date)))
      }
    }
    .frame(width: side, height: side)
    .contentShape(Circle())
    // 10pt before a drag counts, so a resting thumb never scrubs.
    .gesture(
      DragGesture(minimumDistance: 10, coordinateSpace: .local)
        .onChanged(dragChanged)
        .onEnded { _ in dragEnded() }
    )
    .onAppear { runningPeriod = period }
    .onChange(of: period) { newValue in
      freeze()
      runningPeriod = newValue
    }
    .onChange(of: reduceMotion) { _ in freeze() }
    // The title scrubber above is the VoiceOver control for position; two
    // more adjustable elements saying the same thing would only add noise.
    .accessibilityHidden(true)
  }

  private var packDiameter: CGFloat {
    let bare = hubSide + 4
    return bare + (side - bare) * packFill
  }

  private func angle(at date: Date) -> Double {
    guard isTurning, let runningPeriod else { return baseAngle }
    return baseAngle + date.timeIntervalSince(baseDate) / runningPeriod * 360
  }

  /// Saves the current angle as the new base, so whatever drives the angle
  /// next starts from where the hub is now.
  private func freeze() {
    let now = Date()
    baseAngle = angle(at: now)
    baseDate = now
  }

  private func fingerAngle(_ point: CGPoint) -> Double {
    // Screen y grows downward, so clockwise reads as a positive angle.
    atan2(point.y - side / 2, point.x - side / 2) * 180 / .pi
  }

  private func dragChanged(_ value: DragGesture.Value) {
    if drag == nil {
      freeze()
      drag = Drag(
        lastFinger: fingerAngle(value.startLocation),
        startAngle: baseAngle,
        startPosition: position,
        lastPosition: position
      )
    }
    guard var current = drag else { return }

    let finger = fingerAngle(value.location)
    var delta = finger - current.lastFinger
    // atan2 wraps at ±180°; take the short way round.
    if delta > 180 { delta -= 360 }
    if delta < -180 { delta += 360 }
    current.lastFinger = finger
    current.turned += delta

    let newPosition = Tape.position(start: current.startPosition, turnedBy: current.turned, duration: duration)
    if let detent = Tape.detentCrossed(from: current.lastPosition, to: newPosition) {
      Haptics.shared.tick(intensity: detent.isMajor ? 0.9 : 0.4, sharpness: detent.isMajor ? 0.8 : 0.4)
    }
    current.lastPosition = newPosition
    drag = current
    baseAngle = current.startAngle + current.turned
    onScrub(newPosition)
  }

  private func dragEnded() {
    guard let current = drag else { return }
    drag = nil
    baseDate = Date()
    onScrubEnd(current.lastPosition)
  }
}

/// The play/pause key. Same glass as the rail chips when stopped; solid teal
/// while playing, because teal means "now"; glass with a teal glyph while the
/// tape winds up to speed. No border, no shadow.
struct DeckKey: View {
  var isPlaying: Bool
  var isWaiting: Bool
  var action: () -> Void

  private var side: CGFloat { ScreenMetrics.isCompactHeight ? 46 : 52 }
  private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: side * 0.33, style: .continuous) }

  var body: some View {
    Button(action: action) {
      glyph
        .frame(width: side, height: side)
        .background {
          if isPlaying {
            shape.fill(Color.mxAccent)
          }
        }
        .modifier(KeyGlass(isActive: !isPlaying, shape: shape))
        .contentShape(shape)
    }
    .buttonStyle(DeckKeyPressStyle())
    .accessibilityLabel(isPlaying ? "Pause" : (isWaiting ? "Loading. Pause" : "Play"))
  }

  @ViewBuilder
  private var glyph: some View {
    if isPlaying || isWaiting {
      Image(systemName: "pause.fill")
        .font(.system(size: side * 0.32, weight: .bold))
        .foregroundColor(isPlaying ? .black : .mxAccent)
    } else {
      Image(systemName: "play.fill")
        .font(.system(size: side * 0.34, weight: .bold))
        .foregroundColor(.white)
        // Optical centre: a triangle's mass sits left of its frame's centre.
        .offset(x: side * 0.03)
    }
  }
}

/// The rail chips' glass, in the key's rounded-square shape. `isActive: false`
/// drops the glass without changing view identity, so the teal fill can take
/// over without the key re-creating itself mid-press.
private struct KeyGlass: ViewModifier {
  var isActive: Bool
  var shape: RoundedRectangle

  func body(content: Content) -> some View {
    if #available(iOS 26.0, *) {
      content.glassEffect(isActive ? .regular.tint(.black.opacity(0.35)).interactive() : .identity, in: shape)
    } else {
      content.background(shape.fill(.black.opacity(isActive ? 0.4 : 0)))
    }
  }
}

private struct DeckKeyPressStyle: ButtonStyle {
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed && !reduceMotion ? 0.92 : 1)
      .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
  }
}

#Preview {
  CassetteDeck(
    progress: 0.3,
    position: 66,
    duration: 221,
    isPlaying: true,
    isWaiting: false,
    onTogglePlay: {},
    onScrub: { _ in },
    onScrubEnd: { _ in }
  )
  .padding()
  .background(.black)
}
