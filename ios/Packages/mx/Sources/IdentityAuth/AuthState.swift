import Foundation

public enum AuthState: Equatable {
  case loading
  case authenticated(Session)
  case nosession
  case error(String)
}
