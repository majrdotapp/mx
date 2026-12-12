import Foundation
import Models
import SwiftGraphQL

public extension MXVideo {
  static var selection: Selection<MXVideo, Objects.Video> = Selection<MXVideo, Objects.Video> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()

    let path = try $0.path()
    let aspectRatio = try $0.aspectRatio()
    let duration = try $0.duration()
    let poster = try $0.poster(selection: MXImage.selection)

    return MXVideo(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      path: path,
      aspectRatio: aspectRatio,
      duration: duration,
      poster: poster
    )
  }
}
