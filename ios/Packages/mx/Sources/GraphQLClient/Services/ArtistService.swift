import Models
import SwiftGraphQLClient
import SwiftUI

public class ArtistService: GraphQLService, ArtistRepository, ObservableObject {
  public static let shared: ArtistService = .init(graphQLClient: GraphQLClient.shared)

  public func getArtist(slug: String?, withSong songSlug: String?, limit: Int? = nil) async -> Artist? {
    let query = Artist.query(artistSlug: slug, songSlug: songSlug, limit: limit)
    guard let response = try? await graphQLClient.query(query, as: "GetArtistWithSong") else {
      print("something happened")
      return nil
    }
    return response.data
  }

  public func getArtist(id: UUID) async -> Artist? {
    guard let response = try? await graphQLClient.query(Artist.query(id: id), as: "GetArtist") else {
      return nil
    }
    return response.data
  }

  public func fetch(first: Int? = nil, after: String? = nil) async -> Connection<Artist>? {
    // networkOnly: every caller is AppDataManager, which holds the feed in
    // memory and calls this exactly when it wants fresh data (refresh,
    // foreground, pull-to-refresh, pagination). A cacheFirst hit here is
    // never forwarded to the network, so a "refresh" would silently return
    // the process-lifetime first page.
    guard let response = try? await graphQLClient.query(Artist.query(first: first, after: after), as: "GetArtistsV2", policy: .networkOnly) else {
      return nil
    }

    return response.data
  }

  // Follow/unfollow set membership, so repeating them is safe. Retrying keeps
  // the optimistic UI state from silently diverging on a transient failure;
  // the Bool reports whether the mutation persisted so callers can roll back.
  @discardableResult
  public func follow(artist: Artist) async -> Bool {
    let mutation = FanProfile.followArtist(artist: artist)
    return (try? await graphQLClient.mutate(mutation, as: "FollowArtist", retrying: true)) != nil
  }

  @discardableResult
  public func unfollow(artist: Artist) async -> Bool {
    let mutation = FanProfile.unfollowArtist(artist: artist)
    return (try? await graphQLClient.mutate(mutation, as: "UnfollowArtist", retrying: true)) != nil
  }
}
