import Foundation
import GraphQL
import SwiftGraphQL

extension UUID: GraphQLScalar {
  public init(from codable: AnyCodable) throws {
    guard let raw = codable.value as? String else {
      throw UUIDScalarDecodingError.invalidType
    }

    guard let value = UUID(uuidString: raw) else {
      throw UUIDScalarDecodingError.invalidValue
    }

    self = value
  }

  public static var mockValue = UUID()
}

enum UUIDScalarDecodingError: Error {
  case invalidType
  case invalidValue
}
