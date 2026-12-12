import Foundation
import UIKit

public struct SearchResult: Equatable, Hashable {
  public let rank: Int
  public let artistID: UUID
  public let artistName: String
  public let songID: UUID
  public let songTitle: String
  public let label: String

  public init(rank: Int, artistID: UUID, artistName: String, songID: UUID, songTitle: String, label: String) {
    self.rank = rank
    self.artistID = artistID
    self.artistName = artistName
    self.songID = songID
    self.songTitle = songTitle
    self.label = label
  }
}
