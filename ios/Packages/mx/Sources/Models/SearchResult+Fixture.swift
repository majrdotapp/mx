import Foundation

public extension SearchResult {
  static func fixture(
    rank: Int = 1,
    label: String = "Song by Artist",
    artistID: UUID = UUID(),
    artistName: String = "Artist",
    songID: UUID = UUID(),
    songTitle: String = "Song"
  ) -> SearchResult {
    SearchResult(
      rank: rank, artistID: artistID, artistName: artistName, songID: songID, songTitle: songTitle, label: label
    )
  }

  static func fixtures() -> [SearchResult] {
    [
      SearchResult.fixture(rank: 1),
      SearchResult.fixture(rank: 2),
      SearchResult.fixture(rank: 3)
    ]
  }
}
