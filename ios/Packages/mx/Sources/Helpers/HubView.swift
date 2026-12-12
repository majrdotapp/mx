import SwiftUI

/// One cassette hub, the MX brand mark. It turns only where something turns —
/// audio playing or loading — so a turning hub always means "working". A still
/// hub (`period: nil`) is the mark at rest.
///
/// The artwork is cropped square to the hub itself, so the frame you give this
/// view is the size of the hub you see.
public struct HubView: View {
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  @State private var isTurning = false

  /// Seconds per full turn, or `nil` to hold the hub still.
  private let period: Double?

  public init(period: Double? = nil) {
    self.period = period
  }

  public var body: some View {
    Image.hub
      .resizable()
      .scaledToFit()
      // 360° returns to the start, so the repeat has no visible seam.
      .rotationEffect(.degrees(isTurning ? 360 : 0))
      .animation(turn, value: isTurning)
      .accessibilityHidden(true)
      .onAppear {
        isTurning = shouldTurn
      }
      .onChange(of: reduceMotion) { _ in
        // The setting can change while the hub stays mounted, e.g. during a
        // long load. Follow it rather than keeping whatever was true on appear.
        isTurning = shouldTurn
      }
      .onChange(of: period) { _ in
        // Start or stop with the caller, e.g. Offline turning its hubs while a
        // retry runs.
        isTurning = shouldTurn
      }
  }

  private var shouldTurn: Bool {
    period != nil && !reduceMotion
  }

  private var turn: Animation? {
    // Reduce Motion keeps the hub still, and a nil animation is what stops it:
    // turning it on mid-turn sets isTurning false, and an animated return to 0°
    // would unwind the hub backwards forever instead of settling.
    guard let period, shouldTurn else { return nil }

    return .linear(duration: period).repeatForever(autoreverses: false)
  }
}

public extension Image {
  /// The hub artwork on its own, for views that drive its rotation themselves
  /// (the Listen reels follow the finger while scrubbing).
  static let hub = Image("Hub", bundle: .module)
}

#Preview {
  HStack(spacing: 40) {
    HubView(period: 3.6)
    HubView()
  }
  .frame(height: 120)
  .padding()
  .background(.black)
}
