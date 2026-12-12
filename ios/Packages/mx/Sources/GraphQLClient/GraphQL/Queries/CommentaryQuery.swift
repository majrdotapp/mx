import Foundation
import Models
import SwiftGraphQL

public extension Commentary {
  static var selection: Selection<Commentary, Objects.Commentary> =
    Selection<Commentary, Objects.Commentary> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    let start = try $0.start()
    let length = try $0.length()
    let text = try $0.text()
    let audio = try $0.audio(selection: MXAudio.selection.list)

    return Commentary(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      start: start,
      length: length,
      text: text,
      audio: audio
    )
  }
}
