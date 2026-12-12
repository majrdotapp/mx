import Foundation
import SwiftGraphQLClient

public class GraphQLService: NSObject {
  public let graphQLClient: SwiftGraphQLClient.Client

  public init(graphQLClient: SwiftGraphQLClient.Client = GraphQLClient.shared) {
    self.graphQLClient = graphQLClient
  }
}
