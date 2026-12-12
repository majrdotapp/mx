import Foundation
import GraphQL
import SwiftGraphQL

extension Decimal: GraphQLScalar {
  public init(from codable: AnyCodable) throws {
    guard let raw = codable.value as? String else {
      throw DecimalScalarDecodingError.invalidType
    }

    guard let value = Decimal(string: raw) else {
      throw DecimalScalarDecodingError.invalidValue
    }

    self = value
  }

  public static var mockValue = Decimal()
}

public enum DecimalScalarDecodingError: Error {
  case invalidType
  case invalidValue
}
