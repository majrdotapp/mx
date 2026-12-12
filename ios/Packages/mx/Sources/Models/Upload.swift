import Foundation
import UIKit

public struct Upload: Equatable, Identifiable, Hashable {
  public let id: UUID
  public let createdAt: Date
  public let updatedAt: Date

  public let status: UploadStatus
  public let filename: String
  public let fileExtension: String
  public let contentType: String
  public let uploadURL: URL
  public let sourcePath: URL?

  public init(id: UUID, createdAt: Date, updatedAt: Date, status: UploadStatus, filename: String, fileExtension: String, contentType: String, uploadURL: URL, sourcePath: URL?) {
    self.id = id
    self.createdAt = createdAt
    self.updatedAt = updatedAt
    self.status = status
    self.filename = filename
    self.fileExtension = fileExtension
    self.contentType = contentType
    self.uploadURL = uploadURL
    self.sourcePath = sourcePath
  }
}

public extension Upload {
  enum UploadStatus: String, Codable {
    case pending = "PENDING"
    case uploaded = "UPLOADED"
    case processing = "PROCESSING"
    case processed = "PROCESSED"
    case failed = "FAILED"
  }
}
