import Foundation
import Models
import SwiftGraphQL

public extension MXAudio {
  static var selection: Selection<MXAudio, Objects.Audio> =
    Selection<MXAudio, Objects.Audio> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()

    let path = try $0.path()
    let duration = try $0.duration()

    return MXAudio(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      path: path,
      duration: duration
    )
  }
}
