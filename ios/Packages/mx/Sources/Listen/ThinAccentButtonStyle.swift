import Foundation
import Helpers
import SwiftUI

// MARK: Primary

struct ThinAccentButtonStyle: ButtonStyle {
  @Environment(\.isEnabled) var isEnabled

  func makeBody(configuration: Self.Configuration) -> some View {
    return configuration.label
      .padding(.vertical, 2)
      .padding(.horizontal, 20)
      .background(
        Color.mxAccent.opacity(isEnabled ? 1.0 : 0.4)
      )
      .clipShape(Capsule(style: .circular))
      .foregroundColor(
        Color.black.opacity(isEnabled ? 1.0 : 0.5)
      )
      .opacity(configuration.isPressed ? 0.7 : 1)
  }
}

extension ButtonStyle where Self == ThinAccentButtonStyle {
  static var thinAccent: ThinAccentButtonStyle { .init() }
}

#Preview {
  ZStack {
    Color.black
    VStack(spacing: 16) {
      Button("Button", action: {})
        .buttonStyle(.thinAccent)

      Button {} label: {
        Label("Button", systemImage: "checkmark.circle.fill")
      }
      .buttonStyle(.thinAccent)

      Button("Disabled", action: {})
        .buttonStyle(.thinAccent)
        .disabled(true)
    }
    .padding()
  }
}
