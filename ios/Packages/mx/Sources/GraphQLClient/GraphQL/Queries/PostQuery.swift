import Foundation
import Models
import SwiftGraphQL

public extension Post {
  static var selection: Selection<Post, Objects.Post> = Selection<Post, Objects.Post> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    let takenAt = try $0.takenAt()

    let title = try $0.title()
    let caption = try $0.caption()

    let images = try $0.images(selection: MXImage.selection.list)
    let videos = try $0.videos(selection: MXVideo.selection.list)

    let price = try $0.price()
    let rawTier = try $0.tier()
    let tier = OfferTier(rawValue: rawTier.rawValue) ?? OfferTier.free
    let requiresEntitlement = try $0.requiresEntitlement()
    let userHasEntitlement = try $0.userHasEntitlement()

    return Post(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      takenAt: takenAt,
      title: title,
      caption: caption,
      images: images,
      videos: videos,
      price: price,
      tier: tier,
      requiresEntitlement: requiresEntitlement,
      userHasEntitlement: userHasEntitlement
    )
  }
}
