import Foundation

/// Client-side handle pairing an OTP send with its verify. GoTrue keys the
/// challenge on the phone number itself (no device/session id like
/// SuperTokens), so this only needs to carry the E.164 number the code was
/// sent to.
public struct OTPRequest: Equatable {
  public let phoneNumber: String

  public init(phoneNumber: String) {
    self.phoneNumber = phoneNumber
  }
}
