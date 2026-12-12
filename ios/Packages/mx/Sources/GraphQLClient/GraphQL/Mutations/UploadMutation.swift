import Foundation
import Models
import SwiftGraphQL

public extension Upload {
  static var selection: Selection<Upload, Objects.Upload> = Selection<Upload, Objects.Upload> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()

    let _status = try $0.status()
    let status = UploadStatus(rawValue: _status.rawValue) ?? .pending
    let filename = try $0.filename()
    let fileExtension = try $0.fileExtension()
    let contentType = try $0.contentType()
    let uploadURLString = try $0.uploadUrl()
    let sourcePathString = try $0.sourcePath()

    var uploadURL = URL(string: uploadURLString) ?? URL(string: "http://localhost/upload/url")!
    var sourcePath = URL(string: sourcePathString) ?? URL(string: "http://localhost/source/path")!

    return Upload(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      status: status,
      filename: filename,
      fileExtension: fileExtension,
      contentType: contentType,
      uploadURL: uploadURL,
      sourcePath: sourcePath
    )
  }

  static func create(files: [URL]) -> Selection<[Upload], Objects.Mutation> {
    Selection<[Upload], Objects.Mutation> {
      try $0.createUploads(
        input: files.map { file in
          InputObjects.UploadInput(
            contentType: file.mimeType(),
            fileExtension: file.pathExtension,
            filename: file.lastPathComponent,
            sourcePath: file.absoluteString
          )
        },
        selection: Upload.selection.list
      )
    }
  }
}
