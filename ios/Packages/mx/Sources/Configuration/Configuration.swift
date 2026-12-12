import Foundation

public enum Configuration {
  enum Error: Swift.Error {
    case missingKey, invalidValue, previewMode
  }
  
  public enum Environment: String {
    case local
    case development = "dev"
    case production = "prod"
  }
  
  public static func value<T>(for key: String) throws -> T where T: LosslessStringConvertible {
    guard let object = Bundle.main.object(forInfoDictionaryKey: key) else {
      throw Error.missingKey
    }
    
    switch object {
    case let value as T:
      return value
    case let string as String:
      guard let value = T(string) else { fallthrough }
      return value
    default:
      throw Error.invalidValue
    }
  }
  
  /// The value for `key`, or `nil` when it is missing or empty. An empty
  /// xcconfig value still reaches Info.plist as an empty string, so empty
  /// means "not set". Use this for each optional service, so that a build
  /// with no key turns the service off instead of starting it with "".
  static func optionalValue(for key: String) -> String? {
    guard let value: String = try? Configuration.value(for: key), !value.isEmpty else {
      return nil
    }
    return value
  }

  public static var environment: Environment {
    guard let value: String = try? Configuration.value(for: "ENVIRONMENT") else {
      return .local
    }
    
    return Environment(rawValue: value.lowercased()) ?? .local
  }
  
  public static var apiBaseURL: String {
    guard let value: String = try? Configuration.value(for: "API_BASE_URL") else {
      return ""
    }
    
    return value
  }
  
  public static var mediaBaseURL: String {
    guard let value: String = try? Configuration.value(for: "MEDIA_BASE_URL") else {
      return ""
    }

    return value
  }

  /// Shared MAJR identity platform (Supabase) project URL.
  public static var identityURL: String {
    guard let value: String = try? Configuration.value(for: "IDENTITY_URL") else {
      return ""
    }

    return value
  }

  /// Identity publishable (anon) API key — public by design.
  public static var identityPublishableKey: String {
    guard let value: String = try? Configuration.value(for: "IDENTITY_PUBLISHABLE_KEY") else {
      return ""
    }

    return value
  }
  
  /// Stripe publishable key — public by design, shipped in the binary. Must be
  /// from the same Stripe account and mode (test/live) as the API's
  /// `STRIPE_SECRET_KEY`, or Apple Pay confirmation is rejected.
  public static var stripePublishableKey: String {
    guard let value: String = try? Configuration.value(for: "STRIPE_PUBLISHABLE_KEY") else {
      return ""
    }

    return value
  }
  
  public static var sentryDSN: String? {
    return optionalValue(for: "SENTRY_DSN")
  }
  
  /// The PostHog project token, or `nil` on a build that carries none.
  ///
  /// Analytics are off until `POSTHOG_PROJECT_TOKEN` is set in
  /// `Secrets.xcconfig`. The xcconfig substitution still writes the key
  /// into Info.plist as an empty string, so empty is the absent case here — a
  /// missing key alone is not enough to test for.
  public static var postHogProjectToken: String? {
    return optionalValue(for: "POSTHOG_PROJECT_TOKEN")
  }
  
  public static var versionCheckEnabled: Bool {
    guard let value: String = try? Configuration.value(for: "VERSION_CHECK_ENABLED") else {
      return false
    }
    
    return value.lowercased() == "true"
  }
  
  public static var singularSDKKey: String? {
    return optionalValue(for: "SINGULAR_SDK_KEY")
  }
  
  public static var singularSDKSecret: String? {
    return optionalValue(for: "SINGULAR_SDK_SECRET")
  }
  
  public static var timeoutIntervalForRequests: Double {
    return (try? Configuration.value(for: "TIMEOUT_INTERVAL_FOR_REQUESTS")) ?? 20.0
  }

  public static var knockPublishableKey: String? {
    return optionalValue(for: "KNOCK_PUBLISHABLE_KEY")
  }

  public static var knockFeedID: String? {
    return optionalValue(for: "KNOCK_FEED_ID")
  }
  
  public static var knockFeedUserID: String? {
    return optionalValue(for: "KNOCK_FEED_USER_ID")
  }
}
