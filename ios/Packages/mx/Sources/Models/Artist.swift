import Foundation
import UIKit

public struct Artist: Equatable, Hashable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date

  public let name: String
  public let slug: String

  public let storeURL: URL?

  /// True when the artist is on the Sell on MX plan and can put items up for
  /// sale. No default: every query that builds an Artist reads it, so a missing
  /// field fails to compile instead of showing an eligible artist the upsell.
  public let commerceEnabled: Bool

  public let songs: [Song]
  public let coverImage: MXImage?
  public let coverVideo: MXVideo?

  public var isFollowing: Bool? = nil

  public init(id: UUID, createdAt: Date, updatedAt: Date, name: String, slug: String, storeURL: URL?, commerceEnabled: Bool, songs: [Song], coverImage: MXImage?, coverVideo: MXVideo?, isFollowing: Bool? = nil) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.name = name
    self.slug = slug
    self.storeURL = storeURL
    self.commerceEnabled = commerceEnabled
    self.songs = songs
    self.coverImage = coverImage
    self.coverVideo = coverVideo
    self.isFollowing = isFollowing
  }
}
