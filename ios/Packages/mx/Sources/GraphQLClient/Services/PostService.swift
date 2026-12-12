import Foundation
import Models

public class PostService: GraphQLService, PostRepository, ObservableObject {
  public func createPost(songID: UUID? = nil, artistID: UUID? = nil, caption: String = "", uploads: [Upload], price: Decimal? = nil) async -> Post? {
    let mutation = Post.create(
      songID: songID,
      artistID: artistID,
      caption: caption,
      uploadIDs: uploads.map { $0.id },
      price: price
    )

    guard let response = try? await graphQLClient.mutate(mutation, as: "CreatePost") else {
      return nil
    }

    return response.data
  }

  public func createPost(songID: UUID? = nil, artistID: UUID? = nil, input: Post.Input) async -> Post? {
    return await createPost(
      songID: songID,
      artistID: artistID,
      caption: input.caption,
      uploads: input.uploads,
      price: input.price
    )
  }
}
