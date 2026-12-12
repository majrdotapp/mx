import Foundation
import GraphQLClient
import Models

class SongServiceStub: SongRepository {
  func getSong(id: UUID) async -> Song? {
    return .fixture(id: id, title: "Something Someone, Jr.")
  }

  func getSong(artistSlug: String, songSlug: String) async -> Song? {
    return .fixture(title: "Something Someone, Jr.")
  }

  @discardableResult
  func follow(song: Song) async -> Bool { true }

  @discardableResult
  func unfollow(song: Song) async -> Bool { true }
}
