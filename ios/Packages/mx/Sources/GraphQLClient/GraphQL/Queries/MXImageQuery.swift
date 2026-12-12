import Foundation
import Models
import SwiftGraphQL

public extension MXImage {
  static var selection: Selection<MXImage, Objects.Image> = Selection<MXImage, Objects.Image> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()

    let path = try $0.path()
    let aspectRatio = try $0.aspectRatio()

    return MXImage(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      path: path,
      aspectRatio: aspectRatio
    )
  }
}
