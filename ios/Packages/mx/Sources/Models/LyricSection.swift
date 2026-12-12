import Foundation

public enum LyricSectionType: String, Codable {
  case chorus = "CHORUS"
  case verse = "VERSE"
}

public struct LyricSection: Codable, Equatable, Hashable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date
  public let type: LyricSectionType
  public let text: String
  public let sortOrder: Int
  public let commentary: [Commentary]

  public init(id: UUID, createdAt: Date, updatedAt: Date, type: LyricSectionType, text: String, sortOrder: Int, commentary: [Commentary]) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.type = type
    self.text = text
    self.sortOrder = sortOrder
    self.commentary = commentary
  }
}
