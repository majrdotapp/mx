import SwiftUI

/// What a screen shows when it has nothing to show: a still hub and one plain
/// line. The hub is still because nothing is working. A turning hub always
/// means "loading", so an empty screen must never turn one.
///
/// The hub art is white. `colorMultiply(.primary)` keeps it white on dark
/// screens and turns it black on light ones, so one view serves both.
public struct HubEmptyState: View {
  private let message: String

  public init(_ message: String) {
    self.message = message
  }

  public var body: some View {
    VStack(spacing: 16) {
      HubView()
        .colorMultiply(.primary)
        .frame(width: 40, height: 40)
        .opacity(0.5)

      Text(message)
        .font(.system(size: 15))
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
    }
    .padding(.horizontal, 32)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .accessibilityElement(children: .combine)
  }
}

#Preview {
  HubEmptyState("No lyrics yet.")
    .background(.black)
}
