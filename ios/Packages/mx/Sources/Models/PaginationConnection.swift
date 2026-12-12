
import Foundation

public struct Edge<T>: Equatable where T: Equatable {
  public var node: T
  public var cursor: String

  public init(node: T, cursor: String) {
    self.node = node
    self.cursor = cursor
  }
}

public struct PageInfo: Equatable {
  public var hasNextPage: Bool
  public var endCursor: String?

  public init(hasNextPage: Bool, endCursor: String?) {
    self.hasNextPage = hasNextPage
    self.endCursor = endCursor
  }
}

public struct Connection<T>: Equatable where T: Equatable {
  public var edges: [Edge<T>]
  public var pageInfo: PageInfo
  public var totalCount: Int

  public init(edges: [Edge<T>], pageInfo: PageInfo, totalCount: Int) {
    self.edges = edges
    self.pageInfo = pageInfo
    self.totalCount = totalCount
  }
}
