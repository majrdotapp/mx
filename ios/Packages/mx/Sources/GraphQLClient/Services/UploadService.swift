import Foundation
import Models
import Sentry
import SwiftGraphQLClient

public class UploadService: GraphQLService, UploadRepository, ObservableObject {
  public static let shared = UploadService(graphQLClient: GraphQLClient.shared)

  public var savedCompletionHandler: (() -> Void)?
  public var backgroundSession: URLSession = .shared
  let fileManager = FileManager.default
  let sharedContainer: URL
  let uploadsDirectory: URL

  public enum UploadError: Error {
    case creationFailed(files: [URL])
    case uploadFailed
  }

  override public init(graphQLClient: SwiftGraphQLClient.Client = GraphQLClient.shared) {
    let configuration = URLSessionConfiguration.background(
      withIdentifier: "app.majr.mx.BackgroundSessionConfig")
    configuration.sharedContainerIdentifier = "group.app.majr.mx"

    sharedContainer = fileManager.containerURL(
      forSecurityApplicationGroupIdentifier: "group.app.majr.mx")!
    uploadsDirectory = sharedContainer.appendingPathComponent("uploads")
    super.init(graphQLClient: graphQLClient)
    backgroundSession = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
  }

  public func createUploads(files: [URL]) async -> [URL: Upload] {
    let mutation = Upload.create(files: files)

    // Same one-event rule as the purchase paths: the async wrapper captures
    // the GraphQL failure itself, so raising a second, synthetic UploadError
    // here only doubled the count. The file list — the part the generic
    // error does not carry — rides along as a crumb instead.
    let crumb = Breadcrumb()
    crumb.level = .info
    crumb.category = "Upload"
    crumb.message = "Creating uploads"
    crumb.data = ["files": files.map(\.lastPathComponent).joined(separator: ", ")]
    SentrySDK.addBreadcrumb(crumb)

    guard let response = try? await graphQLClient.mutate(mutation, as: "CreateUpload") else {
      print("upload error: \(files)")

      return [:]
    }

    return response.data.reduce(into: [:]) { uploads, next in
      if let url = next.sourcePath {
        uploads[url] = next
      }
    }
  }

  public func copyToSharedContainer(id: UUID, source: URL) -> URL? {
    let ext = source.pathExtension
    let filename = "\(id).\(ext)".lowercased()
    let destination = uploadsDirectory.appendingPathComponent(filename)

    do {
      try fileManager.copyItem(
        at: source,
        to: destination,
        creatingIntermediateDirectories: true,
        overwriteExisting: true)
    } catch {
      print("error copying file to shared container: \(error)")
      return nil
    }

    return destination
  }

  public func uploadInBackground(upload: Upload) {
    guard let source = upload.sourcePath else { return }

    guard let tempFile = copyToSharedContainer(id: upload.id, source: source) else { return }

    var request = URLRequest(url: upload.uploadURL)
    request.httpMethod = "PUT"
    request.setValue(source.mimeType(), forHTTPHeaderField: "Content-Type")
    let uploadTask = backgroundSession.uploadTask(with: request, fromFile: tempFile)
    // The staged copy's path rides on the task so the completion delegate can
    // delete it. taskDescription persists with the background task, so it
    // survives the app relaunching mid-upload.
    uploadTask.taskDescription = tempFile.path
    uploadTask.resume()
  }
}

extension UploadService: URLSessionDelegate {
  public func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    //    os_log(#function, log: log, type: .debug)

    DispatchQueue.main.async {
      self.savedCompletionHandler?()
      self.savedCompletionHandler = nil
    }
  }
}

extension UploadService: URLSessionTaskDelegate {
  // handle the completion of the upload
  public func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    // The task is over either way and nothing retries it, so the staged copy
    // in the shared container is garbage from here on. Without this, every
    // upload leaves a file in the app group forever.
    defer {
      if let stagedPath = task.taskDescription {
        try? fileManager.removeItem(atPath: stagedPath)
      }
    }

    if let error = error {
      print("upload failed: \(error)")
      // Capture the underlying error — a bare UploadError said nothing about
      // what actually went wrong.
      SentrySDK.capture(error: error)
      return
    }

    // No transport error still isn't success: S3 answers an expired presigned
    // URL with a 403 and a cleanly completed task. Without this check that
    // upload logs "complete" and the media is silently lost.
    let status = (task.response as? HTTPURLResponse)?.statusCode
    guard let status, (200 ..< 300).contains(status) else {
      let detail = "upload failed: HTTP \(status.map(String.init) ?? "no response") path=\(task.originalRequest?.url?.path ?? "unknown")"
      print(detail)
      SentrySDK.capture(message: detail)
      return
    }

    print("upload complete")
  }
}
