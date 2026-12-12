import Foundation

// Wire types for the GoTrue REST endpoints this engine uses
// (`/otp`, `/verify`, `/token`, `/logout`).

struct SendOTPBody: Encodable {
  let phone: String
  let createUser: Bool

  enum CodingKeys: String, CodingKey {
    case phone
    case createUser = "create_user"
  }
}

struct VerifyBody: Encodable {
  let phone: String
  let token: String
  let type: String
}

struct RefreshBody: Encodable {
  let refreshToken: String

  enum CodingKeys: String, CodingKey {
    case refreshToken = "refresh_token"
  }
}

struct SessionResponse: Decodable {
  struct User: Decodable {
    let id: String
  }

  let accessToken: String
  let refreshToken: String
  let user: User

  enum CodingKeys: String, CodingKey {
    case accessToken = "access_token"
    case refreshToken = "refresh_token"
    case user
  }
}

/// GoTrue error envelope. Only the machine-readable code is kept — safe to
/// log, unlike anything token- or phone-shaped.
struct ErrorResponse: Decodable {
  let errorCode: String?

  enum CodingKeys: String, CodingKey {
    case errorCode = "error_code"
  }
}
