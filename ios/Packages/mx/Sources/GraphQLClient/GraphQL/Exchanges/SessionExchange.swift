import Combine
import Foundation
import SwiftGraphQLClient

/// Session teardown for in-flight GraphQL work — and nothing else.
///
/// This used to also carry a document cache and request deduplication
/// (inherited from the stock CacheExchange/DedupExchange). Both were inert:
/// the pinned swift-graphql assigns every operation a fresh UUID, so no
/// cache or dedup key ever matched across calls — while the cache still
/// WROTE every result into an unbounded dictionary, leaking memory for the
/// whole session. What remains is the part that works and matters:
///
/// `clear()` (sign-out) tears pending operations down for real: a
/// `.teardown` operation per pending request cancels the in-flight network
/// task in `FetchExchange` (the previous account's response never exists)
/// and completes every subscriber's result stream in the client (a caller
/// awaiting `.first()` fails over instead of hanging forever). As the
/// backstop for a response already crossing the pipeline at that instant,
/// every forwarded query carries a unique token header — the one part of an
/// operation that round-trips to its result unchanged — and a result is
/// delivered only while its token matches the live entry for its id.
public class SessionExchange: Exchange {
  /// Header that carries each forwarded request's identity. Sent to the
  /// server (which ignores it).
  static let tokenHeader = "X-MX-Request-Token"

  /// The token of each operation forwarded to the network and still awaiting
  /// its response, by operation id.
  private var inFlight: [String: (operation: SwiftGraphQLClient.Operation, token: String)] = [:]

  /// Serializes `inFlight` between `clear()` (auth observer's context) and
  /// the Combine closures (upstream publishers' schedulers, including
  /// URLSession's delivery queue).
  private let lock = NSLock()

  /// Sends an operation into the client's pipeline. Captured weakly in
  /// `register` — the client owns its exchanges, so a strong reference here
  /// would be a cycle.
  private var sendOperation: ((SwiftGraphQLClient.Operation) -> Void)?

  public init() {}

  /// Called on sign-out. Cancels every pending request and unblocks its
  /// callers; a response already past the network layer is dropped by the
  /// token gate.
  public func clear() {
    lock.lock()
    let pending = inFlight
    inFlight.removeAll()
    lock.unlock()

    for entry in pending.values {
      sendOperation?(entry.operation.copy(withKind: .teardown))
    }
  }

  public func register(
    client: SwiftGraphQLClient.GraphQLClient,
    operations: AnyPublisher<SwiftGraphQLClient.Operation, Never>,
    next: ExchangeIO
  ) -> AnyPublisher<OperationResult, Never> {
    sendOperation = { [weak clientObject = client as AnyObject] operation in
      (clientObject as? SwiftGraphQLClient.GraphQLClient)?.reexecute(operation: operation)
    }

    let downstream = operations
      .compactMap { operation -> SwiftGraphQLClient.Operation? in
        if operation.kind == .teardown {
          self.lock.lock()
          self.inFlight.removeValue(forKey: operation.id)
          self.lock.unlock()
          return operation
        }

        if operation.kind == .mutation {
          return operation
        }

        let token = UUID().uuidString
        var request = operation.request
        request.setValue(token, forHTTPHeaderField: Self.tokenHeader)
        let stamped = operation.copy(withRequest: request)

        self.lock.lock()
        self.inFlight[operation.id] = (stamped, token)
        self.lock.unlock()

        return stamped
      }
      .eraseToAnyPublisher()

    let upstream = next(downstream)
      .filter { result in
        guard result.operation.kind == .query else { return true }

        let token = result.operation.request.value(forHTTPHeaderField: Self.tokenHeader)
        self.lock.lock()
        let isCurrent = token != nil && self.inFlight[result.operation.id]?.token == token
        if isCurrent {
          self.inFlight.removeValue(forKey: result.operation.id)
        }
        self.lock.unlock()

        // No matching live entry: the forwarded request was torn down — its
        // caller is gone, and delivering the result would hand one account's
        // data to the next.
        return isCurrent
      }
      .eraseToAnyPublisher()

    return upstream
  }
}

private extension SwiftGraphQLClient.Operation {
  // The library's `with(...)` helpers are internal; rebuild through the
  // public initializer instead.
  func copy(withKind kind: Kind) -> Self {
    .init(id: id, kind: kind, request: request, policy: policy, types: types, args: args)
  }

  func copy(withRequest request: URLRequest) -> Self {
    .init(id: id, kind: kind, request: request, policy: policy, types: types, args: args)
  }
}
