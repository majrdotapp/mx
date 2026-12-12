import AppCore
import Configuration
import GraphQLClient
import Helpers
import Models
import SwiftUI

struct VersionCheck<Content: View>: View {
  let content: () -> Content
  @State private var isUnsupportedVersion = false

  init(@ViewBuilder content: @escaping () -> Content) {
    self.content = content
  }

  func fetchVersionStatus(currentVersion: String) async -> Enums.ClientVersionStatus? {
    let query = ClientVersionPolicyQuery.query(version: currentVersion)
    guard let response = try? await GraphQLClient.shared.query(query, as: "GetClientVersionPolicy") else {
      return nil
    }

    return response.data
  }

  func checkVersion() async {
    guard Configuration.versionCheckEnabled else {
      print("version check disabled... skipping")
      return
    }

    if let currentVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String {
      guard let status = await fetchVersionStatus(currentVersion: currentVersion) else {
        // Fetch failure is non-fatal by design: default-allow means we never
        // lock users out because the policy endpoint was unreachable.
        print("failed to fetch client version policy")
        return
      }

      // Only an explicit UPGRADE_REQUIRED blocks. MALFORMED is a server-side
      // verdict on this build's version string — also non-fatal here, so a bad
      // build string can never brick the app.
      if status == .upgradeRequired {
        print("app version: This version of \(ProductInfo.displayName) is no longer supported. Get the latest version from the App Store.")
        isUnsupportedVersion = true
      }
    }
  }

  var unsupported: some View {
    VStack(spacing: 0) {
      Spacer()

      HubView()
        .frame(width: 120, height: 120)

      Spacer()

      VStack(spacing: 8) {
        Text("Update \(ProductInfo.displayName)")
          .font(.title2.weight(.bold))
        Text("This version of \(ProductInfo.displayName) no longer works. Get the latest version from the App Store.")
          .font(.subheadline)
          .foregroundColor(.white.opacity(0.65))
          .multilineTextAlignment(.center)
      }
      .foregroundColor(.white)
      .padding(.bottom, 36)

      Button("Open the App Store") {
        if let url = URL(string: "itms-apps://itunes.apple.com/app/id1634121602") {
          UIApplication.shared.open(url)
        }
      }
      .buttonStyle(.accent)
    }
    .padding(.horizontal, 24)
    .padding(.bottom, 24)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background {
      Color.black
        .ignoresSafeArea()
    }
  }

  var body: some View {
    Group {
      if isUnsupportedVersion {
        unsupported
      } else {
        content()
      }
    }.onAppear {
      Task {
        await checkVersion()
      }
    }
  }
}

struct VersionCheck_Previews: PreviewProvider {
  static var previews: some View {
    VersionCheck {}
  }
}
