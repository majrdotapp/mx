import Foundation

public struct Track: Codable, Equatable, Hashable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date

  public let title: String
  public let caption: String
  public let type: TrackType
  public let sortOrder: Int
  public let coverImage: MXImage?
  public let audio: MXAudio?

  public let price: Decimal?
  public let tier: OfferTier
  public let requiresEntitlement: Bool
  public let userHasEntitlement: Bool?

  public var requiresPurchase: Bool {
    requiresEntitlement && userHasEntitlement == false
  }

  public init(id: UUID, createdAt: Date, updatedAt: Date, title: String, caption: String, type: TrackType, sortOrder: Int, coverImage: MXImage?, audio: MXAudio?, price: Decimal?, tier: OfferTier, requiresEntitlement: Bool, userHasEntitlement: Bool?) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.title = title
    self.caption = caption
    self.type = type
    self.sortOrder = sortOrder
    self.coverImage = coverImage
    self.audio = audio
    self.price = price
    self.tier = tier
    self.requiresEntitlement = requiresEntitlement
    self.userHasEntitlement = userHasEntitlement
  }
}

public extension Track {
  enum TrackType: String, Codable {
    case master = "MASTER"
    case demo = "DEMO"
    case voiceMemo = "VOICE_MEMO"
    case commentary = "COMMENTARY"
  }
}

public extension Track {
  struct Input: Identifiable, Hashable {
    public var id: UUID = .init()
    public var url: URL
    public var title: String
    public var caption: String
    public var trackType: TrackType
    public var upload: Upload?
    /// The sale price. nil means the track is free.
    public var price: Decimal?

    public var filename: String {
      url.lastPathComponent
    }

    public init(url: URL) {
      self.url = url
      self.title = ""
      self.caption = ""
      self.trackType = .voiceMemo
    }
  }
}
