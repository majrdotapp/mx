import Configuration
import SwiftUI

struct UnauthenticatedView: View {
  var onCancel: () -> Void = {}

  var body: some View {
    VStack {
      Text("Sign in to \(ProductInfo.displayName) to share")
        .font(.title)
        .fontWeight(.bold)
        .padding(.bottom, 16)

      Text("Open the \(ProductInfo.displayName) app and sign in to start sharing.")
        .font(.subheadline)
        .foregroundColor(.secondary)
        .multilineTextAlignment(.center)
        .padding(.bottom, 16)

      Button("Close") {
        onCancel()
      }
    }
  }
}
