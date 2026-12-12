import Foundation
import Models
import SwiftGraphQLClient

public final class PostFeedService: GraphQLService, PostFeedRepository {
  public static let shared: PostFeedService = .init(graphQLClient: GraphQLClient.shared)

  public func fetch(seed: Double, first: Int, after: String?) async -> Connection<FeedPost>? {
    // networkOnly: the view model holds the pages it has, and asks only when
    // it wants a new one. A cache hit would hand a new seed's first page the
    // old seed's posts.
    let query = FeedPost.discover(seed: seed, first: first, after: after)
    guard let response = try? await graphQLClient.query(query, as: "DiscoverPosts", policy: .networkOnly) else {
      return nil
    }
    return response.data
  }
}
