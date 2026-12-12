import Analytics
import AppCore
import Auth
import Combine
import Foundation
import GraphQLClient
import IdentityAuth
import Models
import NavigationStack
import PhoneNumberKit
import SwiftUI
import UIKit

extension LoginView {
  @MainActor
  class ViewModel: ObservableObject {
    var phoneNumberKit = PhoneNumberKit()
    var onLoginComplete: (AuthState) -> Void
    private let authClient = AuthClient.shared
    private var cancelBag: Set<AnyCancellable> = []
    private let codeLength = 6
    
    @Published var phoneNumberText: String = ""
    @Published var otpRequest: OTPRequest?
    @Published var code: String = ""
    @Published var failedAttempts = 0
    @Published var navigationStack: NavigationStackCompat = .init()
    @Published var isLoading = false
    @Published var isValidPhoneNumber = false
    @Published var isPresentingNetworkError = false
    @Published var networkErrorMessage = ViewModel.connectionErrorMessage

    static let connectionErrorMessage = "Please check your connection and try again."
    static let rateLimitErrorMessage =
      "A code was sent less than a minute ago. Wait one minute, and then tap Resend Code."
    
    private var viewStack: [String] = ["PhoneNumber"]
    var currentView: String? {
      viewStack.last
    }
    
    func pushView<Content: View>(name: String, @ViewBuilder content: () -> Content) {
      navigationStack.push(content())
      viewStack.append(name)
    }
    
    func popView() {
      navigationStack.pop()
      let _ = viewStack.popLast()
    }
    
    init(onLoginComplete: @escaping (AuthState) -> Void) {
      self.onLoginComplete = onLoginComplete
      
      // weak: the sink lives in self.cancelBag, so a strong capture is a
      // retain cycle — one leaked ViewModel (and its PhoneNumberKit
      // metadata) per visit to the sign-in screen.
      $code
        .receive(on: RunLoop.main)
        .removeDuplicates()
        .sink { [weak self] newCode in
          guard let self else { return }
          if newCode.count > self.codeLength {
            // limit max input length to code length
            self.code = String(newCode.prefix(self.codeLength))
          } else if newCode.count == self.codeLength {
            // automatically verify code when length is reached
            Task {
              await self.handleVerifyCode()
            }
          }
        }
        .store(in: &cancelBag)
    }
    
    func validatePhoneNumber() {
      guard let _ = try? phoneNumberKit.parse(phoneNumberText) else {
        print("not a valid phone number: \(phoneNumberText)")
        isValidPhoneNumber = false
        return
      }
      isValidPhoneNumber = true
    }
    
    func handleSendCode() async {
      guard let parsed = try? phoneNumberKit.parse(phoneNumberText) else {
        print("not a valid phone number: \(phoneNumberText)")
        return
      }
      
      let formatted = phoneNumberKit.format(parsed, toType: .e164)
      
      isLoading = true
      
      // push next screen first (don't wait on response)
      pushView(name: "OTP") { OTPView(vm: self) }

      do {
        otpRequest = try await authClient.sendCode(phoneNumber: formatted)
      } catch {
        // The user is already on the OTP screen waiting for an SMS that will
        // never arrive — say so instead of just stopping the spinner.
        print("failed to send code: \(error)")
        // The identity server allows one code each 60 seconds for a phone.
        networkErrorMessage =
          error as? IdentityAuth.AuthClient.AuthError == .requestFailed(code: "over_sms_send_rate_limit")
          ? Self.rateLimitErrorMessage
          : Self.connectionErrorMessage
        isPresentingNetworkError = true
      }

      isLoading = false
    }
    
    func getFanProfile() async -> FanProfile? {
      guard case let .authenticated(session) = authClient.state else {
//        assertionFailure("can't check for FanProfile because we're not authenticated")
        return nil
      }
      
      let query = FanProfile.query(userID: session.userID)
      guard let response = try? await GraphQLClient.shared.query(query, as: "GetFanProfile"),
            let fanProfile = response.data
      else {
        return nil
      }
      
      return fanProfile
    }
    
    func handleVerifyCode() async {
      isLoading = true

      guard let otpRequest = otpRequest else {
        // The code was never sent, so there is nothing to verify against.
        code = ""
        isLoading = false
        networkErrorMessage = Self.connectionErrorMessage
        isPresentingNetworkError = true
        return
      }

      let verified: Bool
      do {
        verified = try await authClient.verify(code: code, for: otpRequest)
      } catch {
        // Transport failure: the server never judged the code, so this is not
        // a wrong-code attempt — don't count it or report it as one.
        print("verify request failed: \(error)")
        code = ""
        isLoading = false
        networkErrorMessage = Self.connectionErrorMessage
        isPresentingNetworkError = true
        return
      }

      guard verified else {
        print("failed to verify code")
        failedAttempts += 1
        code = ""
        isLoading = false

        Analytics.capture(.onboardingOTPVerifyFailed, ["failed_attempts": failedAttempts])
        return
      }
      
      if let fanProfile = await getFanProfile(),
         let _ = fanProfile.email
      {
        print("FanProfile found: \(fanProfile)")
        onLoginComplete(authClient.state)
      } else {
        print("FanProfile not found")
        pushView(name: "FanProfile") {
          FanProfileView(
            onUpdateFanProfile: handleUpdateFanProfile,
            onSkip: {
              Analytics.capture(.onboardingFanProfileSkipped)
              self.onLoginComplete(self.authClient.state)
            }
          )
        }
      }
      
      isLoading = false
    }
    
    func handleBack() {
      popView()
    }
    
    func handleUpdateFanProfile(
      birthday: Date?,
      email: String,
      location: String
    ) async {
      isLoading = true
      
      guard case let .authenticated(session) = authClient.state else {
        assertionFailure("Failed updating Fan Profile. Session is nil... (this should not happen)")
        return
      }
      
      let mutation = FanProfile.update(
        userID: session.userID,
        birthday: birthday,
        email: email,
        location: location
      )
      
      // Idempotent: the same profile fields for the same user. Retry through
      // transient failures so onboarding doesn't stall on a brief outage.
      guard let _ = try? await GraphQLClient.shared.mutate(mutation, as: "UpdateFanProfile", retrying: true) else {
        assertionFailure("FanProfile: Failed to update Fan Profile")
        return
      }
      
      isLoading = false
      onLoginComplete(authClient.state)
      
      Analytics.capture(.onboardingFanProfileCompleted)
    }
  }
}
