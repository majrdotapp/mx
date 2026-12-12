import Configuration
import GraphQLClient
import Models
import Sentry
import SwiftUI

struct RootView: View {
  var urls: [URL]
  var onComplete: () -> Void = {}
  var onCancel: () -> Void = {}
  var userService: UserRepository = UserService(graphQLClient: GraphQLClient.shared)

  @State private var currentUser: Models.User?
  @State private var loadingUser = true

  var loading: Bool {
    authClient.state == .loading || loadingUser
  }

  @StateObject var authClient = AuthClient.shared

  var body: some View {
    NavigationStack {
      if loading {
        ProgressView()
      } else if case .authenticated = authClient.state {
        if (currentUser?.roles == .artist || currentUser?.roles == .admin) && currentUser?.memberOf.count ?? 0 > 0 && currentUser?.memberOf.contains(where: { $0.songs.count > 0 }) == true {
          ArtistShareView(urls: urls, currentUser: currentUser!, onComplete: onComplete, onCancel: onCancel)
        } else {
          VStack {
            Text("Share to \(ProductInfo.displayName)")
              .font(.title)
              .fontWeight(.bold)
              .padding(.bottom, 16)

            Text("Only artists with a song on \(ProductInfo.displayName)\ncan share images and videos.")
              .font(.subheadline)
              .foregroundColor(.secondary)
              .multilineTextAlignment(.center)
              .padding(.bottom, 16)

            Button("Close") {
              onCancel()
            }
          }
        }
      } else {
        UnauthenticatedView(onCancel: onCancel)
      }
    }
    .toolbar {
      ToolbarItem(placement: .topBarLeading) {
        Button("Cancel") {
          onCancel()
        }
      }
      ToolbarItem(placement: .principal) {
        VStack {
          Text("Share on \(ProductInfo.displayName)")
            .font(.system(size: 16, weight: .bold))
        }
      }
    }
    .task {
      SentrySDK.start { options in
        options.dsn = Configuration.sentryDSN
        options.environment = Configuration.environment.rawValue
        options.enabled = Configuration.sentryDSN != nil
        options.debug = Configuration.sentryDSN == nil
        options.enableAppHangTracking = false
      }

      // No analytics SDK here on purpose. This extension started Mixpanel and
      // then never sent an event, so all it produced was automatic app-lifecycle
      // events fired from a share sheet — indistinguishable from the app's own,
      // and counted against the same numbers. Start one again only alongside an
      // event the extension actually reports.
    }
    .onAppear {
      Task {
        self.currentUser = await userService.me()
        self.loadingUser = false
      }
    }
  }
}
