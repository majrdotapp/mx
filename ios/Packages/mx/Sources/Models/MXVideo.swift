import AVFoundation
import Combine
import Foundation
import Helpers
import SwiftUI
import UIKit

public struct MXVideo: Codable, Equatable, Hashable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date

  public let path: String
  public let aspectRatio: Double
  public let duration: Int
  public let poster: MXImage

  public var url: URL? {
    URL(mediaPath: path)
  }

  public var contentMode: ContentMode {
    return aspectRatio < 1 ? .fill : .fit
  }

  public init(id: UUID, createdAt: Date, updatedAt: Date, path: String, aspectRatio: Double, duration: Int, poster: MXImage) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.path = path
    self.aspectRatio = aspectRatio
    self.duration = duration
    if poster.url?.lastPathComponent.contains("thumbnail.webp") == true {
      self.poster = MXImage(id: poster.id, createdAt: poster.createdAt, updatedAt: poster.updatedAt, path: poster.path.replacingOccurrences(of: "thumbnail.webp", with: "poster.webp"), aspectRatio: poster.aspectRatio)
    } else {
      self.poster = poster
    }
  }
}
