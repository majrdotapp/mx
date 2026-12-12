import Foundation
import Models

public protocol UserRepository {
  func me() async -> User?
  func sellingTerms() async -> SellingTerms?
}
