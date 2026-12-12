import Foundation
import UIKit

public struct Song: Codable, Equatable, Hashable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date
  public var releasedAt: Date? = nil

  public let artistID: UUID

  public let status: SongStatus

  public let title: String
  public let slug: String

  public let coverImage: MXImage?
  public let coverVideo: MXVideo?

  public let price: Decimal?
  public let tier: OfferTier
  public let requiresEntitlement: Bool
  public var userHasEntitlement: Bool? = nil

  public var isFollowing: Bool? = nil

  public var posts: [Post] = []
  public var tracks: [Track] = []
  public var lyrics: [LyricSection] = []

  public var premiumPosts: [Post] = []
  public var premiumTracks: [Track] = []

  public var isPromoted: Bool
  /// The song sells paid posts or tracks, whether or not the fan owns them
  /// (`Song.hasPaidExtras` on the API). False where the query did not ask.
  public var hasPaidExtras: Bool = false

  public var requiresPurchase: Bool {
    requiresEntitlement && userHasEntitlement == false
  }

  // HACK
  // using this property to force state reset on Listen view after song is purchased
  // so the tracks get loaded into the MainAudioPlayer
  public var uniquePurchaseIdentifier: String {
    id.uuidString + (requiresPurchase ? "_unpurchased" : "_purchased")
  }

  public init(
    id: UUID,
    createdAt: Date,
    updatedAt: Date,
    releasedAt: Date? = nil,
    artistID: UUID,
    status: SongStatus,
    title: String,
    slug: String,
    coverImage: MXImage?,
    coverVideo: MXVideo?,
    price: Decimal?,
    tier: OfferTier,
    requiresEntitlement: Bool,
    userHasEntitlement: Bool? = nil,
    isFollowing: Bool? = nil,
    posts: [Post] = [],
    tracks: [Track] = [],
    // Empty, never fixture text: every production mapper passes lyrics
    // explicitly, so the only thing a lorem-ipsum default could ever do is
    // ship placeholder verses to a customer through a missed call site.
    lyrics: [LyricSection] = [],
    premiumPosts: [Post] = [],
    premiumTracks: [Track] = [],
    isPromoted: Bool = false,
    hasPaidExtras: Bool = false
  ) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.releasedAt = releasedAt
    self.artistID = artistID
    self.status = status
    self.title = title
    self.slug = slug
    self.coverImage = coverImage
    self.coverVideo = coverVideo
    self.price = price
    self.tier = tier
    self.requiresEntitlement = requiresEntitlement
    self.userHasEntitlement = userHasEntitlement
    self.isFollowing = isFollowing
    self.posts = posts
    self.tracks = tracks
    self.lyrics = lyrics
    self.premiumPosts = premiumPosts
    self.premiumTracks = premiumTracks
    self.isPromoted = isPromoted
    self.hasPaidExtras = hasPaidExtras
  }
}

public extension Song {
  enum SongStatus: String, Codable {
    case draft = "DRAFT"
    case released = "RELEASED"
  }
}
