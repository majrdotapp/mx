import Combine
import Foundation
import GraphQL
import Sentry
import SwiftGraphQLClient

struct ErrorLoggingExchange: Exchange {
  func register(
    client: SwiftGraphQLClient.GraphQLClient,
    operations: AnyPublisher<SwiftGraphQLClient.Operation, Never>,
    next: @escaping ExchangeIO
  ) -> AnyPublisher<OperationResult, Never> {
    let downstream = operations
      .eraseToAnyPublisher()

    let upstream = next(downstream)
      .handleEvents(receiveOutput: { result in
        guard result.operation.kind != .teardown else { return }

        if let error = result.error {
          print(error)
        }
      })
      .eraseToAnyPublisher()

    return upstream
  }
}
