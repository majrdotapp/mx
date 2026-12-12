import Foundation
import Models
import SwiftGraphQL

public extension LyricSection {
  static var selection: Selection<LyricSection, Objects.LyricSection> =
    Selection<LyricSection, Objects.LyricSection> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    let rawType = try $0.type()
    let type = LyricSectionType(rawValue: rawType.rawValue) ?? LyricSectionType.verse
    let text = try $0.text()
    let sortOrder = try $0.sortOrder()
    let commentary = try $0.commentary(selection: Commentary.selection.list)

    return LyricSection(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      type: type,
      text: text,
      sortOrder: sortOrder,
      commentary: commentary
    )
  }
}
