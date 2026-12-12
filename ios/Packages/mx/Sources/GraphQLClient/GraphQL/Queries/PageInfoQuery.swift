import Foundation
import Models
import SwiftGraphQL

public extension PageInfo {
  static var selection: Selection<PageInfo, Objects.PageInfo> = Selection<PageInfo, Objects.PageInfo> {
    let hasNextPage = try $0.hasNextPage()
    let endCursor = try $0.endCursor()

    return PageInfo(
      hasNextPage: hasNextPage,
      endCursor: endCursor
    )
  }
}
