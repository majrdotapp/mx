// The retry idea follows https://www.swiftbysundell.com/articles/retrying-an-async-swift-task/.
// This code is a new implementation (jitter, a retry test, and cancellation).

import Foundation

public extension URLError {
  /// Failures that a new attempt can fix: the request never completed for
  /// reasons outside the app's control. Anything else (bad URL, unsupported
  /// scheme, certificate trust, ...) fails identically on every attempt.
  var isTransient: Bool {
    switch self.code {
    case .timedOut,
         .cannotFindHost,
         .cannotConnectToHost,
         .networkConnectionLost,
         .dnsLookupFailed,
         .notConnectedToInternet,
         .dataNotAllowed:
      return true
    default:
      return false
    }
  }
}

public extension Task where Failure == Error {
  /// Retries `operation` with exponential backoff and full jitter.
  ///
  /// Between attempts, sleeps a random interval between 0 and
  /// `baseDelay * 2^(attempt - 1)`, capped at `maxDelay`. The jitter spreads
  /// simultaneous failures out instead of letting every client hammer the
  /// backend in lockstep during an incident.
  ///
  /// Only errors that `shouldRetry` classifies as transient are retried;
  /// everything else — and cancellation — is thrown immediately. The default
  /// retries transient `URLError`s only.
  @discardableResult
  static func retrying(
    priority: TaskPriority? = nil,
    maxAttempts: Int = 4,
    baseDelay: TimeInterval = 1,
    maxDelay: TimeInterval = 30,
    shouldRetry: @Sendable @escaping (Error) -> Bool = { ($0 as? URLError)?.isTransient ?? false },
    operation: @Sendable @escaping () async throws -> Success
  ) -> Task {
    Task(priority: priority) {
      // The loop covers every attempt but the last; the final attempt runs
      // after it so its error always propagates to the caller.
      for attempt in 1 ..< max(maxAttempts, 1) {
        do {
          return try await operation()
        } catch {
          // Cancellation is a verdict, not a transient failure: retrying a
          // cancelled operation resurrects work its owner already tore down
          // (e.g. a sign-out cancelling in-flight queries). Qualified because
          // inside a Task extension the bare name resolves to an instance
          // member, not the _Concurrency struct.
          guard !(error is _Concurrency.CancellationError), shouldRetry(error) else { throw error }

          let cap = min(maxDelay, baseDelay * pow(2, Double(attempt - 1)))
          let delay = TimeInterval.random(in: 0 ... cap)
          print("Task retrying attempt \(attempt) of \(maxAttempts) failed; retrying in \(delay)s")
          try await Task<Never, Never>.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
        }
      }

      try Task<Never, Never>.checkCancellation()
      return try await operation()
    }
  }
}
