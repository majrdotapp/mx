import Foundation
import GraphQL
import SwiftGraphQL

extension Date: GraphQLScalar {
  public init(from codable: AnyCodable) throws {
    guard let raw = codable.value as? String else {
      throw DateTimeScalarDecodingError.invalidType
    }

    guard let date = raw.iso8601withFractionalSeconds else {
      throw DateTimeScalarDecodingError.invalidValue
    }

    self = date
  }

  public static var mockValue = Date.now
}

public enum DateTimeScalarDecodingError: Error {
  case invalidType
  case invalidValue
}
