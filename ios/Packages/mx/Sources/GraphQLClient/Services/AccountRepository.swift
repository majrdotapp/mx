import Foundation

public protocol AccountRepository {
  func createAccountDeletionRequest() async -> UUID?
}
