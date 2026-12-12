import Combine
import Configuration
import Foundation
import GraphQL
import Models
import SwiftGraphQL
import SwiftGraphQLClient

public enum GraphQLClient {
  private static let endpoint = URL(string: "\(Configuration.apiBaseURL)/graphql")!

  private static let encoder = {
    let encoder = JSONEncoder()
    encoder.dateEncodingStrategy = .iso8601withFractionalSeconds
    return encoder
  }()

  static let session = SessionExchange()

  /// Tears down every pending request. Must run on sign-out: a late response
  /// (profile, feed, purchases) would otherwise be delivered to the next
  /// account that signs in on this device. There is no document cache to
  /// clear — see the note on the exchanges below.
  public static func clearCache() {
    session.clear()
  }

  static let config = {
    let config = SwiftGraphQLClient.ClientConfiguration()
    config.logger.logLevel = .warning

    return config
  }()

  // The pinned swift-graphql assigns every operation a fresh UUID, so no
  // cache or dedup key ever matches across calls — document caching was
  // inert (every query already hit the network) while still WRITING every
  // result into an unbounded dictionary. SessionExchange therefore carries
  // no document cache; it exists for sign-out teardown — cancelling
  // in-flight requests, unblocking their callers, and token-gating a
  // response still crossing the pipeline at that instant.
  public static let shared = SwiftGraphQLClient.Client(
    request: URLRequest(url: endpoint, timeoutInterval: Configuration.timeoutIntervalForRequests),
    exchanges: [
      session,
      SentryExchange(),
      ErrorLoggingExchange(),
      FetchExchange(encoder: encoder),
    ],
    config: config
  )
}
