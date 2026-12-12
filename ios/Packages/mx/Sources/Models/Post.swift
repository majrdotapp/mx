import Foundation
import SwiftUI

public struct Post: Codable, Equatable, Hashable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date
  public let takenAt: Date?

  public let title: String
  public let caption: String
  public var image: MXImage? = nil
  public var video: MXVideo? = nil
  public var images: [MXImage] = []
  public var videos: [MXVideo] = []

  public let price: Decimal?
  public let tier: OfferTier
  public let requiresEntitlement: Bool
  public let userHasEntitlement: Bool?

  public var requiresPurchase: Bool {
    requiresEntitlement && userHasEntitlement == false
  }

  public enum MediaType {
    case video(MXVideo)
    case image(MXImage)
    case none
  }

  public var mediaType: MediaType {
    if let video = video {
      return .video(video)
    }
    if let image = image {
      return .image(image)
    }

    return .none
  }

  public init(id: UUID, createdAt: Date, updatedAt: Date, takenAt: Date?, title: String, caption: String, image: MXImage? = nil, video: MXVideo? = nil, images: [MXImage], videos: [MXVideo], price: Decimal?, tier: OfferTier, requiresEntitlement: Bool, userHasEntitlement: Bool?) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.takenAt = takenAt
    self.title = title
    self.caption = caption
    self.image = image
    self.video = video
    self.images = images
    self.videos = videos
    self.price = price
    self.tier = tier
    self.requiresEntitlement = requiresEntitlement
    self.userHasEntitlement = userHasEntitlement
  }
}

public extension Post {
  struct Input {
    public var fileURLs: [URL]
    public var caption: String
    public var uploads: [Upload]
    /// The sale price. nil means the post is free.
    public var price: Decimal?

    public init(urls: [URL]) {
      self.fileURLs = urls
      self.caption = ""
      self.uploads = []
    }
  }
}
