import Foundation
import Models

public protocol UploadRepository {
  func createUploads(files: [URL]) async -> [URL: Upload]
  func uploadInBackground(upload: Upload)
}
