import Foundation
import Models
import SwiftGraphQL

public extension Track {
  /// A nil `price` sends neither `tier` nor `price`, the same request a free
  /// track always made. A price sends `tier: PAID` with it; the server checks
  /// that the artist can sell and that the price is buyable.
  static func create(
    songID: UUID,
    title: String,
    caption: String,
    trackType: TrackType,
    uploadID: UUID,
    price: Decimal?
  ) -> Selection<Track, Objects.Mutation> {
    Selection<Track, Objects.Mutation> {
      try $0.createTrack(
        input: InputObjects.CreateTrackInput(
          caption: OptionalArgument(absent: caption),
          price: OptionalArgument(absent: price),
          tier: OptionalArgument(absent: price == nil ? nil : Enums.OfferTier.paid),
          title: title,
          type: OptionalArgument(absent: Enums.TrackType(rawValue: trackType.rawValue)),
          uploadId: uploadID
        ),
        songId: OptionalArgument(present: songID),
        selection: Track.selection
      )
    }
  }
}
