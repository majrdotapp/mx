import Foundation

public struct Commentary: Codable, Equatable, Hashable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date
  public let start: Int
  public let length: Int
  public let text: String
  public let audio: [MXAudio]

  public init(id: UUID, createdAt: Date, updatedAt: Date, start: Int, length: Int, text: String, audio: [MXAudio]) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.start = start
    self.length = length
    self.text = text
    self.audio = audio
  }
}
