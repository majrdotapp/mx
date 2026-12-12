import Foundation
import Helpers
import Knock

struct FeedItemPayload: Codable, Identifiable {
  var id: String?
  var updatedAt: Date
  var eventType: String
  var userID: UUID
  var artistID: UUID
  var songID: UUID
  var postID: UUID?
  var trackID: UUID?

  var songSlug: String
  var songTitle: String
  var songCoverImage: String
  var artistSlug: String
  var artistName: String
  var artistCoverImage: String
  var title: String?
  var caption: String?
  var previewImage: String?
  var mediaCount: Int

  init(with data: [String: AnyCodable]) throws {
    let encoder = JSONEncoder()
    let decoder = JSONDecoder()
    encoder.dateEncodingStrategy = .iso8601withFractionalSeconds
    decoder.dateDecodingStrategy = .iso8601withFractionalSeconds
    let jsonData = try encoder.encode(data)
    self = try decoder.decode(Self.self, from: jsonData)
  }
}

extension FeedItemPayload {
  enum CodingKeys: String, CodingKey {
    case id
    case updatedAt
    case eventType
    case userID = "userId"
    case artistID = "artistId"
    case songID = "songId"
    case postID = "postId"
    case trackID = "trackId"
    case songSlug
    case songTitle
    case artistSlug
    case songCoverImage
    case artistName
    case artistCoverImage
    case title
    case caption
    case previewImage
    case mediaCount
  }
}

extension Knock.FeedItem {
  var payload: FeedItemPayload? {
    if let data = data {
      do {
        return try FeedItemPayload(with: data)
      } catch {
        print("Error decoding FeedItemData: \(error)")
      }
    }
    return nil
  }
}
