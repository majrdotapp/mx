import Foundation
import Models

public protocol ArtistRepository {
  func getArtist(slug: String?, withSong songSlug: String?, limit: Int?) async -> Artist?
  // Search results carry only IDs, and the search index covers artists the
  // paged feed has not fetched yet — this is how a result beyond the fetched
  // pages gets resolved.
  func getArtist(id: UUID) async -> Artist?
  func fetch(first: Int?, after: String?) async -> Connection<Artist>?
  // Returns whether the mutation was persisted, so callers can roll back
  // optimistic state on failure.
  @discardableResult
  func follow(artist: Artist) async -> Bool
  @discardableResult
  func unfollow(artist: Artist) async -> Bool
}
