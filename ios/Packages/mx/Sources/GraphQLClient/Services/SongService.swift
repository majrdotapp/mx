import Foundation
import Models
import SwiftGraphQLClient

public class SongService: GraphQLService, SongRepository, ObservableObject {
  public static let shared: SongService = .init(graphQLClient: GraphQLClient.shared)

  public func getSong(id: UUID) async -> Song? {
    let query = Song.query(id: id)

    // networkOnly: the only caller is the post-purchase refresh, which exists
    // to observe the server-side unlock. A cached response would return the
    // still-locked song and the purchase would not unlock until relaunch.
    guard let response = try? await graphQLClient.query(query, as: "GetSongByID", policy: .networkOnly) else {
      return nil
    }

    return response.data
  }

  public func getSong(artistSlug: String, songSlug: String) async -> Song? {
    let query = Song.query(artistSlug: artistSlug, songSlug: songSlug)

    guard let response = try? await graphQLClient.query(query, as: "GetSongByArtistAndSongSlugs") else {
      return nil
    }

    return response.data
  }

  // Follow/unfollow set membership, so repeating them is safe. Retrying keeps
  // the optimistic UI state from silently diverging on a transient failure;
  // the Bool reports whether the mutation persisted so callers can roll back.
  @discardableResult
  public func follow(song: Song) async -> Bool {
    let mutation = FanProfile.followSong(song: song)
    return (try? await graphQLClient.mutate(mutation, as: "FollowSong", retrying: true)) != nil
  }

  @discardableResult
  public func unfollow(song: Song) async -> Bool {
    let mutation = FanProfile.unfollowSong(song: song)
    return (try? await graphQLClient.mutate(mutation, as: "UnfollowSong", retrying: true)) != nil
  }
}
