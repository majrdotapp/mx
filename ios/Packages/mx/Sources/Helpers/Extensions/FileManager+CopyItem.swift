import Foundation

public extension FileManager {
  func copyItem(
    at sourceURL: URL,
    to destinationURL: URL,
    creatingIntermediateDirectories: Bool = false,
    overwriteExisting: Bool = false
  ) throws {
    if creatingIntermediateDirectories {
      let directoryURL = destinationURL.deletingLastPathComponent()
      try createDirectory(at: directoryURL, withIntermediateDirectories: true, attributes: nil)
    }

    if overwriteExisting, fileExists(atPath: destinationURL.path) {
      try removeItem(at: destinationURL)
    }

    try copyItem(at: sourceURL, to: destinationURL)
  }

  func list(at directoryURL: URL) {
    if let enumerator = enumerator(at: directoryURL, includingPropertiesForKeys: [.isDirectoryKey], options: []) {
      for case let fileURL as URL in enumerator {
        do {
          let fileAttributes = try fileURL.resourceValues(forKeys: [.isDirectoryKey])
          if fileAttributes.isDirectory == false {
            print(fileURL.path) // Prints the path of the file
          }
        } catch {
          print("Error getting attributes of file: \(error.localizedDescription)")
        }
      }
    }
  }
}
