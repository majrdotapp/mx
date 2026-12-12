import Foundation
import Models

public protocol SongRepository {
  func getSong(id: UUID) async -> Song?
  func getSong(artistSlug: String, songSlug: String) async -> Song?
  // Returns whether the mutation was persisted, so callers can roll back
  // optimistic state on failure.
  @discardableResult
  func follow(song: Song) async -> Bool
  @discardableResult
  func unfollow(song: Song) async -> Bool
}
