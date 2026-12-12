import Foundation
import SwiftUI

struct ScaleButtonStyle: ButtonStyle {
  @Environment(\.isEnabled) var isEnabled

  func makeBody(configuration: Self.Configuration) -> some View {
    return configuration.label
      .scaleEffect(configuration.isPressed ? 1.3 : 1.0)
  }
}

extension ButtonStyle where Self == ScaleButtonStyle {
  static var scale: ScaleButtonStyle { .init() }
}
