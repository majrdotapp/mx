import Foundation
import Helpers
import SwiftUI


// MARK: Primary

/// The primary action on a full-screen step: a teal capsule with a black label.
/// Teal means "go" across MX, and black on teal passes contrast where white
/// does not.
struct AccentButtonStyle: ButtonStyle {
  @Environment(\.isEnabled) var isEnabled

  func makeBody(configuration: Self.Configuration) -> some View {
    return configuration.label
      .padding(.vertical, 16)
      .frame(maxWidth: .infinity)
      .font(.system(size: 17, weight: .semibold))
      .background(
        Capsule().fill(Color.mxAccent.opacity(isEnabled ? 1.0 : 0.4))
      )
      .foregroundColor(
        Color.black.opacity(isEnabled ? 1.0 : 0.5)
      )
      // The Next and Finish buttons swap their label for a spinner while they wait.
      .tint(.black)
      .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

extension ButtonStyle where Self == AccentButtonStyle {
    static var accent: AccentButtonStyle { .init() }
}

// MARK: - Previews

struct ButtonStyle_Previews: PreviewProvider {
  static var previews: some View {
    ZStack {
      Color.black
      VStack(spacing: 16) {
        Button("Button", action: { })
          .buttonStyle(.accent)

        Button {} label: {
          Label("Button", systemImage: "checkmark.circle.fill")
        }
        .buttonStyle(.accent)

        Button("Disabled", action: { })
          .buttonStyle(.accent)
          .disabled(true)

      }
      .padding()
    }
  }
}
