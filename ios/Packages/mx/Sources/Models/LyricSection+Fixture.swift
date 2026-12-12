import Foundation

public extension LyricSection {
  static func fixture(
    type: LyricSectionType = .verse,
    text: String = "",
    sortOrder: Int = 0,
    commentary: [Commentary] = []
  ) -> LyricSection {
    return LyricSection(
      id: UUID(),
      createdAt: Date(),
      updatedAt: Date(),
      type: type,
      text: text,
      sortOrder: 0,
      commentary: commentary
    )
  }
}
