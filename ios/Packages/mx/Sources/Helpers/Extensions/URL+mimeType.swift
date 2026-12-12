import UniformTypeIdentifiers

/// The MIME type for a file name extension, such as `image/jpeg` for `jpg`.
/// An unknown extension gives `application/octet-stream`.
private func mimeTypeForExtension(_ pathExtension: String) -> String {
  UTType(filenameExtension: pathExtension)?.preferredMIMEType ?? "application/octet-stream"
}

public extension NSURL {
  func mimeType() -> String {
    mimeTypeForExtension(pathExtension ?? "")
  }
}

public extension URL {
  func conformsTo(type utType: UTType) -> Bool {
    UTType(filenameExtension: pathExtension)?.conforms(to: utType) ?? false
  }

  func mimeType() -> String {
    mimeTypeForExtension(pathExtension)
  }
}

public extension NSString {
  func mimeType() -> String {
    mimeTypeForExtension(pathExtension)
  }
}

public extension String {
  func mimeType() -> String {
    (self as NSString).mimeType()
  }
}
