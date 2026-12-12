import Shimmer
import SwiftUI

extension View {
  @ViewBuilder func loading(_ isLoading: Bool = true) -> some View {
    if isLoading {
      self
        .redacted(reason: .placeholder)
        .shimmering(
          active: isLoading,
          animation: Animation.linear(duration: 1).delay(0).repeatForever(autoreverses: false),
          gradient: Gradient(colors: [
            .black.opacity(0.5), // translucent
            .black, // opaque
            .black.opacity(0.5) // translucent
          ])
        )
    } else {
      self
    }
  }
}
