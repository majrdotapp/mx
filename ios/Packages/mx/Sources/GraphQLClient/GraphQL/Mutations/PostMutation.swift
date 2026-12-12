import Foundation
import Models
import SwiftGraphQL

public extension Post {
  /// A nil `price` sends neither `tier` nor `price`, the same request a free
  /// post always made. A price sends `tier: PAID` with it; the server checks
  /// that the artist can sell and that the price is buyable.
  static func create(
    songID: UUID?,
    artistID: UUID?,
    caption: String,
    uploadIDs: [UUID],
    price: Decimal?
  ) -> Selection<Post, Objects.Mutation> {
    Selection<Post, Objects.Mutation> { (mutation: Fields<Objects.Mutation>) in
      try mutation.createPost(
        artistId: OptionalArgument(absent: artistID),
        input: InputObjects.CreatePostInput(
          caption: OptionalArgument(present: caption),
          price: OptionalArgument(absent: price),
          tier: OptionalArgument(absent: price == nil ? nil : Enums.OfferTier.paid),
          uploadIds: uploadIDs
        ),
        songId: OptionalArgument(absent: songID),
        selection: Post.selection
      )
    }
  }
}
