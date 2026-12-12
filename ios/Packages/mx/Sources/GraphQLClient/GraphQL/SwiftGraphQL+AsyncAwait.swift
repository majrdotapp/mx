import Combine
import Foundation
import GraphQL
import Helpers
import Sentry
import SwiftGraphQL
import SwiftGraphQLClient

public enum GraphQLAsyncError: Error {
  case finishedWithoutValue
}

/// Reports the error that ends an operation — the one that survived the
/// retry schedule (or wasn't retryable). SentryExchange used to capture
/// inside the pipeline, which runs once per ATTEMPT: with retries capped at
/// 4, an outage produced four events per query per client. Capturing here,
/// above the retry loop, yields exactly one event per user-visible failure,
/// and the per-attempt breadcrumbs SentryExchange still records ride along
/// on it. Cancellation is a verdict from our own teardown, not a failure.
private func captureFinalFailure(_ error: Error) {
  // finishedWithoutValue is the non-retrying paths' spelling of the same
  // teardown (the retrying paths convert it to CancellationError).
  if error is CancellationError { return }
  if case GraphQLAsyncError.finishedWithoutValue = error { return }
  SentrySDK.capture(error: error)
}

/// Retries only failures that a new attempt can fix.
///
/// - `.network`: transport-level `URLError`s (timeouts, connection drops) are
///   retried when transient.
/// - `.graphql`: retried unless the rejection is an auth error — see the
///   inline note.
/// - `.unknown`: raised when the response body isn't a GraphQL result at all.
///   Our schema-generated selections always decode a well-formed 200, so in
///   practice this is a gateway/5xx error page — the closest observable proxy
///   for HTTP 5xx (`FetchExchange` discards the status code). Retried.
private let retryTransientOnly: @Sendable (Error) -> Bool = { error in
  switch error {
  case let combined as CombinedError:
    switch combined {
    case let .network(urlError):
      return urlError.isTransient
    case let .graphql(errors):
      // The server executed the request — but "executed" spans both permanent
      // rejections (validation, bad input) and transient incidents (resolver
      // timeouts, upstream outages), and the payload cannot reliably
      // distinguish them. Retry, bounded by the jittered backoff: a wasted
      // bounded retry is cheaper than failing a user's action mid-incident.
      // Auth rejections are the exception — AuthURLProtocol already refreshed
      // and retried below this layer, and looping here would multiply
      // token-refresh traffic.
      return !errors.contains { $0.message.contains("UNAUTHENTICATED") }
    case .unknown:
      return true
    }
  case let urlError as URLError:
    return urlError.isTransient
  default:
    return false
  }
}

/// Awaits an unstructured retrying task and forwards the caller's
/// cancellation into it. Without this, cancelling the awaiting task (e.g. a
/// deadline task group) leaves the retry task running through its full
/// retry-and-sleep schedule.
private func awaitCancellable<Success>(_ task: Task<Success, Error>) async throws -> Success {
  try await withTaskCancellationHandler {
    try await task.value
  } onCancel: {
    task.cancel()
  }
}

public extension SwiftGraphQLClient.Client {
  /// Executes a query request with given execution parameters.
  func query(
    _ args: ExecutionArgs,
    request: URLRequest? = nil,
    policy: SwiftGraphQLClient.Operation.Policy = .cacheFirst
  ) async throws -> SwiftGraphQLClient.OperationResult {
    do {
      return try await awaitCancellable(Task.retrying(shouldRetry: retryTransientOnly) {
        do {
          return try await self.query(args, request: request, policy: policy).first()
        } catch GraphQLAsyncError.finishedWithoutValue {
          // A query stream that completes without a value was torn down
          // (sign-out cancels in-flight operations). Retrying would resurrect
          // the request outside the teardown's reach — surface it as
          // cancellation, which the retry loop refuses to retry.
          throw CancellationError()
        }
      })
    } catch {
      captureFinalFailure(error)
      throw error
    }
  }

  /// Mutations run exactly once by default: a retry after an ambiguous failure
  /// can execute the mutation twice. Pass `retrying: true` only for mutations
  /// that are safe to repeat (idempotent), like syncing a device token.
  func mutate(
    _ args: ExecutionArgs,
    request: URLRequest? = nil,
    policy: SwiftGraphQLClient.Operation.Policy = .cacheFirst,
    retrying: Bool = false
  ) async throws -> OperationResult {
    do {
      if retrying {
        return try await awaitCancellable(Task.retrying(shouldRetry: retryTransientOnly) {
          try await self.mutate(args, request: request, policy: policy).first()
        })
      }

      return try await self.mutate(args, request: request, policy: policy).first()
    } catch {
      captureFinalFailure(error)
      throw error
    }
  }
}

public extension SwiftGraphQLClient.GraphQLClient {
  /// Executes a query request with given execution parameters.
  func query<T, TypeLock>(
    _ selection: Selection<T, TypeLock>,
    as operationName: String? = nil,
    request: URLRequest? = nil,
    policy: SwiftGraphQLClient.Operation.Policy = .cacheFirst
  ) async throws -> DecodedOperationResult<T> where TypeLock: GraphQLHttpOperation {
    do {
      return try await awaitCancellable(Task.retrying(shouldRetry: retryTransientOnly) {
        do {
          return try await self.query(selection, as: operationName, request: request, policy: policy).first()
        } catch GraphQLAsyncError.finishedWithoutValue {
          // Same teardown-vs-retry rule as the ExecutionArgs overload above.
          throw CancellationError()
        }
      })
    } catch {
      captureFinalFailure(error)
      throw error
    }
  }

  /// Mutations run exactly once by default: a retry after an ambiguous failure
  /// can execute the mutation twice. Pass `retrying: true` only for mutations
  /// that are safe to repeat (idempotent), like syncing a device token.
  func mutate<T, TypeLock>(
    _ selection: Selection<T, TypeLock>,
    as operationName: String? = nil,
    request: URLRequest? = nil,
    policy: SwiftGraphQLClient.Operation.Policy = .cacheFirst,
    retrying: Bool = false
  ) async throws -> DecodedOperationResult<T> where TypeLock: GraphQLHttpOperation {
    do {
      if retrying {
        return try await awaitCancellable(Task.retrying(shouldRetry: retryTransientOnly) {
          try await self.mutate(selection, as: operationName, request: request, policy: policy).first()
        })
      }

      return try await self.mutate(selection, as: operationName, request: request, policy: policy).first()
    } catch {
      captureFinalFailure(error)
      throw error
    }
  }
}

/// Bridges one publisher value to a checked continuation, resuming exactly
/// once — on a value, a failure, an empty completion, or task cancellation.
/// Cancellation also cancels the underlying subscription, so a pending
/// network request cannot hold the awaiting task past its deadline.
private final class FirstValueSubscription<Output>: @unchecked Sendable {
  private let lock = NSLock()
  private var continuation: CheckedContinuation<Output, Error>?
  private var cancellable: AnyCancellable?
  private var isCancelled = false

  func store(continuation: CheckedContinuation<Output, Error>) {
    lock.lock()
    if isCancelled {
      lock.unlock()
      continuation.resume(throwing: CancellationError())
      return
    }
    self.continuation = continuation
    lock.unlock()
  }

  func store(cancellable: AnyCancellable) {
    lock.lock()
    if isCancelled || continuation == nil {
      lock.unlock()
      cancellable.cancel()
      return
    }
    self.cancellable = cancellable
    lock.unlock()
  }

  func resume(with result: Result<Output, Error>) {
    lock.lock()
    let continuation = self.continuation
    let cancellable = self.cancellable
    self.continuation = nil
    self.cancellable = nil
    lock.unlock()

    cancellable?.cancel()
    continuation?.resume(with: result)
  }

  func cancel() {
    lock.lock()
    isCancelled = true
    let continuation = self.continuation
    let cancellable = self.cancellable
    self.continuation = nil
    self.cancellable = nil
    lock.unlock()

    cancellable?.cancel()
    continuation?.resume(throwing: CancellationError())
  }
}

public extension Publisher {
  /// Takes the first emitted value, or throws if the publisher fails,
  /// completes without a value, or the awaiting task is cancelled.
  func first() async throws -> Output {
    let subscription = FirstValueSubscription<Output>()

    return try await withTaskCancellationHandler {
      try await withCheckedThrowingContinuation { continuation in
        subscription.store(continuation: continuation)

        let cancellable = self.first()
          .sink { result in
            switch result {
            case .finished:
              subscription.resume(with: .failure(GraphQLAsyncError.finishedWithoutValue))
            case let .failure(error):
              subscription.resume(with: .failure(error))
            }
          } receiveValue: { value in
            subscription.resume(with: .success(value))
          }

        subscription.store(cancellable: cancellable)
      }
    } onCancel: {
      subscription.cancel()
    }
  }
}
