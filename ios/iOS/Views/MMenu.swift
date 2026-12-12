import AppCore
import Auth
import Discover
import GraphQLClient
import Helpers
import Kingfisher
import Search
import SwiftUI

@MainActor
struct MMenu: View {
  var accountService: AccountService = .init(graphQLClient: GraphQLClient.shared)
  var appDataManager: AppDataManager = .shared

  @State var isRefreshing: Bool = false
  @State var isPresentingConfirm: Bool = false
  @State var isPresentingDeleteAccount: Bool = false
  @State var isPresentingDeleteAccountSuccess: Bool = false
  @State var isPresentingDeleteAccountFailure: Bool = false

  @MainActor
  func handleSignOut() {
    // The state change drives the full per-user teardown (cache, defaults,
    // Core Data, identities) via AppDelegate's auth-state observer, which
    // also covers forced sign-outs that never pass through this menu.
    AuthClient.shared.signout()
  }

  @MainActor
  func handleDeleteAccount() {
    Task {
      guard let _ = await accountService.createAccountDeletionRequest() else {
        self.isPresentingDeleteAccountFailure = true
        return
      }

      self.isPresentingDeleteAccountSuccess = true
    }
  }

  var body: some View {
    Menu {
      Button("Sign Out") {
        isPresentingConfirm = true
      }
    } label: {
      Image("Refresh")
        .foregroundColor(.white)
        .legibilityShadow(color: .black)
        .rotationEffect(isRefreshing ? .degrees(360) : .degrees(0))
        .animation(.linear(duration: 1).speed(1), value: isRefreshing)
        .padding(6)
        .glassIconBackground()
    }
    primaryAction: {
      isRefreshing = true
      Task {
        // A new shuffle of the mix, and fresh artist data behind it.
        async let mix: Void = DiscoverFeedViewModel.shared.refresh()
        async let artists: Void = appDataManager.refresh(force: true)
        _ = await (mix, artists)
        isRefreshing = false
      }
    }
    .frame(width: 32, height: 32)
    .confirmationDialog(
      "Are you sure?",
      isPresented: $isPresentingConfirm
    ) {
      Button("Sign Out", role: .destructive) {
        self.handleSignOut()
      }
      Button("Delete Account", role: .destructive) {
        self.isPresentingDeleteAccount = true
      }
    }
    .alert(
      "Are you sure you want to delete your account?", isPresented: $isPresentingDeleteAccount,
      actions: {
        // actions
        Button("Yes, I'm sure", role: .destructive) {
          handleDeleteAccount()
        }
      },
      message: {
        Text(
          "This is permanent. All of your data will be removed and you will lose access to previous purchases. Account deletion can take up to 72 hours."
        )
      }
    )
    .alert(
      "Your account has been deleted.", isPresented: $isPresentingDeleteAccountSuccess,
      actions: {
        Button("Ok", role: .cancel) {
          handleSignOut()
        }
      },
      message: {
        Text("You will now be signed out.")
      }
    )
    .alert(
      "Failed to delete your account.", isPresented: $isPresentingDeleteAccountFailure,
      actions: {
        Button("Ok", role: .cancel) {}
      },
      message: {
        Text("Please try again.")
      }
    )
    .onChange(of: isPresentingConfirm) {
      print("isPresentingConfirm: \($0)")
    }
  }
}

#Preview {
  VStack {
    HStack {
      MMenu()
        .frame(width: 35)
      Spacer()
      SearchBar(searchText: .constant("foo"), isFetching: .constant(false))
    }
    .padding(.horizontal, 20)

    Spacer()
  }
  .background {
    KFImage(URL(string: "https://picsum.photos/900/1600")!)
      .resizable()
      .scaledToFill()
      .zoomable(
        minimumScale: 0.6,
        maximumScale: 5.0
      ).ignoresSafeArea()
  }
}
