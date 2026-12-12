import Foundation
import Models

public class AccountService: GraphQLService, AccountRepository, ObservableObject {
  public func createAccountDeletionRequest() async -> UUID? {
    let mutation = AccountDeletionRequest.create()

    guard let response = try? await graphQLClient.mutate(mutation, as: "CreateAccountDeletionRequest") else {
      return nil
    }

    return response.data
  }
}
