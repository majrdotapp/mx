import Foundation
import Models

public protocol TrackRepository {
  func createTrack(
    songID: UUID,
    title: String,
    caption: String,
    trackType: Track.TrackType,
    upload: Upload,
    price: Decimal?
  ) async -> Track?

  func createTrack(
    songID: UUID,
    input: Track.Input
  ) async -> Track?
}
