import Foundation

public extension Artist {
  static func fixture(
    id: UUID = UUID(),
    name: String = "Foo Fighters",
    slug: String = "foo-fighters",
    storeURL: URL? = URL(string: "https://www.example.com"),
    commerceEnabled: Bool = false,
    songs: [Song] = [],
    isFollowing: Bool = false
  ) -> Artist {
    Artist(
      id: id,
      createdAt: Date(),
      updatedAt: Date(),
      name: name,
      slug: slug,
      storeURL: storeURL,
      commerceEnabled: commerceEnabled,
      songs: songs,
      coverImage: .fixture(),
      coverVideo: nil,
      isFollowing: isFollowing
    )
  }
}
