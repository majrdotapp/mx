import Foundation
import Models

public protocol PostRepository {
  func createPost(songID: UUID?, artistID: UUID?, caption: String, uploads: [Upload], price: Decimal?) async -> Post?
  func createPost(songID: UUID?, artistID: UUID?, input: Post.Input) async -> Post?
}
