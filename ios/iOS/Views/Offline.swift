import Helpers
import SwiftUI

/// Shown when the first load cannot reach the server. The hubs are the Splash's
/// hubs, stopped: the tape is not moving. They turn again while a retry runs.
struct Offline: View {
  var onRefresh: (@MainActor () async -> Void)?

  @State private var isRetrying = false

  var body: some View {
    VStack(spacing: 0) {
      Spacer()

      VStack(spacing: 18) {
        hub(period: 3.6)
        hub(period: 2.6)
      }
      .opacity(isRetrying ? 1 : 0.4)
      .accessibilityHidden(true)

      Spacer()

      VStack(spacing: 8) {
        Text(isRetrying ? "Connecting" : "No connection")
          .font(.title2.weight(.bold))
        Text(isRetrying ? "One moment." : "Check Wi-Fi or mobile data, then try again.")
          .font(.subheadline)
          .foregroundColor(.white.opacity(0.65))
          .multilineTextAlignment(.center)
      }
      .foregroundColor(.white)
      .padding(.bottom, 36)

      Button("Try again") {
        Task {
          isRetrying = true
          await onRefresh?()
          isRetrying = false
        }
      }
      .buttonStyle(.accent)
      .disabled(isRetrying)
    }
    .padding(.horizontal, 24)
    .padding(.bottom, 24)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background {
      Color.black
        .ignoresSafeArea()
    }
  }

  private func hub(period: Double) -> some View {
    HubView(period: isRetrying ? period : nil)
      .frame(width: 120, height: 120)
  }
}

struct Offline_Previews: PreviewProvider {
  static var previews: some View {
    Offline()
  }
}
