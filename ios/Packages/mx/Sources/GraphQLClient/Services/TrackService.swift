import Foundation
import Models

public class TrackService: GraphQLService, TrackRepository, ObservableObject {
  public func createTrack(
    songID: UUID,
    title: String,
    caption: String,
    trackType: Track.TrackType,
    upload: Upload,
    price: Decimal?
  ) async -> Track? {
    let mutation = Track.create(
      songID: songID,
      title: title,
      caption: caption,
      trackType: trackType,
      uploadID: upload.id,
      price: price
    )

    guard let response = try? await graphQLClient.mutate(mutation, as: "CreateTrack") else {
      return nil
    }

    return response.data
  }

  public func createTrack(
    songID: UUID,
    input: Track.Input
  ) async -> Track? {
    guard let upload = input.upload else { return nil }

    return await createTrack(
      songID: songID,
      title: input.title,
      caption: input.caption,
      trackType: input.trackType,
      upload: upload,
      price: input.price
    )
  }
}
