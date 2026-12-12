import Helpers
import SwiftUI

/// The loading screen: the two hubs of a cassette, turning the way they do
/// while a tape plays. The motion is the loading indicator — there is no
/// separate spinner.
///
/// The launch screen (`LaunchHubs` in Assets.xcassets) draws these two hubs
/// still, at this same size and spacing, so cold launch hands off to this view
/// without a jump. Change one and you must regenerate the other.
struct Splash: View {
  // Hub size and the distance between hub centres, as drawn in the design.
  static let hubSize: CGFloat = 157
  static let hubCentreDistance: CGFloat = 285

  // A cassette turns both hubs the same way, at speeds that differ with how
  // much tape each one carries. The take-up side starts nearly empty, so it
  // turns faster than the supply side. Two different periods read as one tape
  // in motion; a single period reads as two copies of the same animation.
  private let supplyPeriod: Double = 3.6
  private let takeUpPeriod: Double = 2.6

  var body: some View {
    ZStack {
      Color.black
        .ignoresSafeArea()

      VStack(spacing: Self.hubCentreDistance - Self.hubSize) {
        HubView(period: supplyPeriod)
          .frame(width: Self.hubSize, height: Self.hubSize)
        HubView(period: takeUpPeriod)
          .frame(width: Self.hubSize, height: Self.hubSize)
      }
    }
    .ignoresSafeArea()
    // Collapse the whole screen into the one thing it means.
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Loading")
  }
}

#Preview {
  Splash()
}
