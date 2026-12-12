import AppCore
import Auth
import Foundation
import IdentityAuth
import SwiftUI

public struct AuthWrapperView<Content: View>: View {
  @StateObject var authClient = AuthClient.shared
  @State private var showLoginView: Bool?
  // AuthState is Equatable on the Session, so the ~hourly token refresh
  // publishes a distinct .authenticated value and onChange fires for it.
  // This tracks whether the previous state was already authenticated, so
  // only a real sign-in — a transition INTO authenticated — reloads app
  // data. Reloading on every token refresh collapses the feed to page one
  // mid-scroll.
  @State private var wasAuthenticated = false
  
  let content: Content
  
  func handleLoginComplete(state: AuthState) {
    if case .authenticated = state {
      showLoginView = false
    }
  }
  
  init(@ViewBuilder content: () -> Content) {
    self.content = content()
  }
  
  public var body: some View {
    Group {
      if showLoginView == true {
        LoginView(onLoginComplete: handleLoginComplete)
      } else if showLoginView == false {
        content
      } else {
        Splash()
      }
    }
    .transition(.opacity)
    .onAppear {
      switch AuthClient.shared.state {
      case .error:
        fallthrough
      case .nosession:
        fallthrough
      case .loading:
        showLoginView = true
      case .authenticated:
        // A session restored from the keychain arrives before any onChange.
        // Without seeding this, the first token refresh would look like a
        // sign-in and reload the feed mid-session.
        showLoginView = false
        wasAuthenticated = true
      }
    }
    .onChange(of: authClient.state) { state in
      var isAuthenticated = false
      if case .authenticated = state { isAuthenticated = true }
      let isSignIn = isAuthenticated && !wasAuthenticated
      wasAuthenticated = isAuthenticated

      // short circuit if we're already in login view
      // so user has a chance to complete fan profile
      if showLoginView == true {
        if isSignIn {
          Task {
            // Force: an auth transition can swap the user, so per-user fields
            // (isFollowing, entitlements) must not survive the freshness window.
            await AppDataManager.shared.refresh(force: true)
          }
        }
        return
      }

      guard isAuthenticated else {
        showLoginView = true
        return
      }

      if isSignIn {
        Task {
          // Force: see above — a fresh sign-in must reload per-user state.
          await AppDataManager.shared.refresh(force: true)
        }
      }

      withAnimation {
        showLoginView = false
      }
    }
  }
}
