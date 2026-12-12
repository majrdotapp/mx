import Foundation
import SwiftUI
import UIKit

public struct MXImage: Codable, Equatable, Hashable, Identifiable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date

  public let path: String
  public let aspectRatio: Double

  public var url: URL? {
    if ProcessInfo.processInfo.environment["XCODE_RUNNING_FOR_PREVIEWS"] == "1" {
      URL(string: path)
    } else {
      URL(mediaPath: path)
    }
  }

  public var contentMode: ContentMode {
    return aspectRatio < 1 ? .fill : .fit
  }

  public init(id: UUID, createdAt: Date, updatedAt: Date, path: String, aspectRatio: Double) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.path = path
    self.aspectRatio = aspectRatio
  }

  public func hash(into hasher: inout Hasher) {
    hasher.combine(id)
    hasher.combine(updatedAt)
  }
}
