import Foundation

public extension Post {
  static func fixture(
    id: UUID = UUID(),
    createdAt: Date = Date(),
    updatedAt: Date = Date(),
    takenAt: Date = Date(),
    title: String = "",
    caption: String = "Deserunt amet proident aliquip proident consequat. Cupidatat dolor elit dolor exercitation proident aliqua est cupidatat cillum esse proident in eiusmod sit Lorem. Culpa eu do laborum proident.",
    images: [MXImage] = [MXImage.fixture()],
    videos: [MXVideo] = [],
    price: Decimal = 0.0,
    tier: OfferTier = .free,
    requiresEntitlement: Bool = false,
    userHasEntitlement: Bool = false
  ) -> Post {
    Post(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      takenAt: takenAt,
      title: title,
      caption: caption,
      image: images.first,
      video: videos.first,
      images: images,
      videos: videos,
      price: price,
      tier: tier,
      requiresEntitlement: requiresEntitlement,
      userHasEntitlement: userHasEntitlement
    )
  }
}
