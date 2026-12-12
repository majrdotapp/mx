import Foundation
import Models
import SwiftGraphQL

public extension SearchResult {
  static var selection: Selection<SearchResult, Objects.SearchResult> =
    Selection<SearchResult, Objects.SearchResult> {
    let rank = try $0.rank()
    let artistID = try $0.artistId()
    let artistName = try $0.artistName()
    let songID = try $0.songId()
    let songTitle = try $0.songTitle()
    let label = try $0.label()

    return SearchResult(
      rank: rank,
      artistID: artistID,
      artistName: artistName,
      songID: songID,
      songTitle: songTitle,
      label: label
    )
  }

  static func search(query: String, n: Int = 5) -> Selection<[SearchResult], Objects.Query> {
    Selection<[SearchResult], Objects.Query> {
      try $0.search(n: OptionalArgument(integerLiteral: n), query: query, selection: SearchResult.selection.list)
    }
  }
}
