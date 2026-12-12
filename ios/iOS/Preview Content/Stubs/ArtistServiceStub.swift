import Foundation
import GraphQLClient
import Models

class ArtistServiceStub: ArtistRepository {
  func getArtist(slug: String?, withSong songSlug: String?, limit: Int?) async -> Artist? {
    .fixture()
  }

  func getArtist(id: UUID) async -> Artist? {
    .fixture()
  }

  func fetch(first: Int?, after: String?) async -> Connection<Artist>? {
    Connection<Artist>(
      edges: [
        Edge<Artist>(node: .fixture(name: "Example Artist A"), cursor: "abc"),
        Edge<Artist>(node: .fixture(name: "Example Artist B"), cursor: "def"),
        Edge<Artist>(node: .fixture(name: "Example Artist C"), cursor: "ghi"),
      ],
      pageInfo: .init(hasNextPage: false, endCursor: "ghi"),
      totalCount: 3
    )
  }

  @discardableResult
  func follow(artist: Artist) async -> Bool { true }

  @discardableResult
  func unfollow(artist: Artist) async -> Bool { true }
}
