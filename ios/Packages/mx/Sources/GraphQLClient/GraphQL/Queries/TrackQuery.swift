import Foundation
import Models
import SwiftGraphQL

public extension Track {
  static var selection: Selection<Track, Objects.Track> = Selection<Track, Objects.Track> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()

    let title = try $0.title()
    let caption = try $0.caption()
    let rawType = try $0.type()
    let type = TrackType(rawValue: rawType.rawValue) ?? TrackType.master
    let sortOrder = try $0.sortOrder() ?? 1
    let coverImage = try $0.coverImage(selection: MXImage.selection.nullable)
    let audio = try $0.audio(selection: MXAudio.selection.nullable)

    let price = try $0.price()
    let rawTier = try $0.tier()
    let tier = OfferTier(rawValue: rawTier.rawValue) ?? OfferTier.free
    let requiresEntitlement = try $0.requiresEntitlement()
    let userHasEntitlement = try $0.userHasEntitlement()

    return Track(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      title: title,
      caption: caption,
      type: type,
      sortOrder: sortOrder,
      coverImage: coverImage,
      audio: audio,
      price: price,
      tier: tier,
      requiresEntitlement: requiresEntitlement,
      userHasEntitlement: userHasEntitlement
    )
  }
}
