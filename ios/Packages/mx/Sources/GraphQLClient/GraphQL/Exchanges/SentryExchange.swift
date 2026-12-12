import Combine
import Foundation
import GraphQL
import Sentry
import SwiftGraphQLClient

public struct SentryExchange: SwiftGraphQLClient.Exchange {
  public func register(
    client: SwiftGraphQLClient.GraphQLClient,
    operations: AnyPublisher<SwiftGraphQLClient.Operation, Never>,
    next: ExchangeIO
  ) -> AnyPublisher<OperationResult, Never> {
    let downstream = operations
      .handleEvents(receiveOutput: { operation in
        guard operation.kind != .teardown else { return }

        let crumb = Breadcrumb()
        crumb.level = .info
        crumb.category = "GraphQL"
        crumb.message = "Executing GraphQL request"
        crumb.data = [
          "operationName": operation.args.operationName as Any,
          "kind": operation.kind.rawValue,
          "id": operation.id,
        ]
        SentrySDK.addBreadcrumb(crumb)
      })
      .eraseToAnyPublisher()

    let upstream = next(downstream)
      .handleEvents(receiveOutput: { result in
        guard result.operation.kind != .teardown else { return }

        let crumb = Breadcrumb()
        crumb.level = .info
        crumb.category = "GraphQL"
        crumb.message = "Completed GraphQL request"
        crumb.data = [
          "operationName": result.operation.args.operationName as Any,
          "kind": result.operation.kind.rawValue,
          "id": result.operation.id,
          "success": true.description,
        ]

        if let err = result.error {
          crumb.level = .error
          crumb.data!["success"] = false.description
          crumb.data!["error"] = "\(err)"
          // The query text only — never the variables. SyncDeviceToken's
          // variables carry the APNs device token, a device credential this
          // app deliberately keeps out of logs.
          crumb.data!["query"] = result.operation.args.query
        }

        // Breadcrumb only. This exchange runs once per ATTEMPT — the retry
        // loop above the client re-runs the whole pipeline — so capturing
        // here turned one outage into an event per attempt per query.
        // The async layer captures the FINAL failure once, after retries
        // are exhausted, and these attempt crumbs ride along on that event.
        SentrySDK.addBreadcrumb(crumb)
      })
      .eraseToAnyPublisher()

    return upstream
  }
}
