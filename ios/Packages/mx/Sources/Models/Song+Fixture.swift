import Foundation

public extension Song {
  static func fixture(
    id: UUID = UUID(),
    artistID: UUID = UUID(),
    status: SongStatus = .released,
    title: String,
    createdAt: Date = Date(),
    updatedAt: Date = Date(),
    slug: String? = nil,
    coverImage: MXImage = MXImage.fixture(),
//    coverVideo: nil,
    price: Decimal = 6.99,
    tier: OfferTier = .paid,
    requiresEntitlement: Bool = true,
    userHasEntitlement: Bool = false
  ) -> Song {
    Song(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      artistID: artistID,
      status: status,
      title: title,
      slug: slug ?? title.replacingOccurrences(of: " ", with: "-").lowercased(),
      coverImage: coverImage,
      coverVideo: nil,
      price: price,
      tier: tier,
      requiresEntitlement: requiresEntitlement,
      userHasEntitlement: userHasEntitlement
    )
  }
}
