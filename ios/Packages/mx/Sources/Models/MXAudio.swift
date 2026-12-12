import Foundation

public struct MXAudio: Codable, Equatable, Hashable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date
  public let path: String
  public let duration: Int

  public var url: URL? {
    URL(mediaPath: path)
  }

  public init(id: UUID, createdAt: Date, updatedAt: Date, path: String, duration: Int) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.path = path
    self.duration = duration
  }
}
