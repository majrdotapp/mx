import Analytics
import Auth
import IdentityAuth
import NavigationStack
import PhoneNumberKit
import SwiftUI
import UIKit

struct LoginView: View {
  @StateObject private var vm: ViewModel

  var onLoginComplete: (AuthState) -> Void

  init(onLoginComplete: @escaping (AuthState) -> Void) {
    self._vm = StateObject(wrappedValue: ViewModel(onLoginComplete: onLoginComplete))
    self.onLoginComplete = onLoginComplete
  }

  var body: some View {
    NavigationStackView(navigationStack: vm.navigationStack) {
      PhoneNumberView(vm: vm)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background {
      Color.black
        .ignoresSafeArea()
    }
    // The UIKit notification, not `@Environment(\.scenePhase)`. This app has a
    // UIKit lifecycle — `AppDelegate` plus `SceneDelegate` hosting `RootView`
    // in a `UIHostingController` — and SwiftUI only drives `scenePhase` from
    // its own `App`/`Scene` lifecycle. Read from here it stayed `.active`, so
    // the `.onChange` this replaced never ran and this event never fired, under
    // Mixpanel either. `SceneDelegate` already takes the same route for
    // `session_ended`.
    //
    // `currentView` is optional, and an optional inside the property dictionary
    // serializes as `Optional("PhoneNumber")`. Unwrap it here.
    .onReceive(
      NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification)
    ) { _ in
      Analytics.capture(.onboardingAbandoned, ["step": vm.currentView ?? "unknown"])
    }
  }
}

// struct LoginView_Previews: PreviewProvider {
//    static var previews: some View {
//        LoginView()
////        .environmentObject(authClient)
//    }
// }
