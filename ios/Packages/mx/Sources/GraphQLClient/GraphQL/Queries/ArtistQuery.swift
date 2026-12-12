import Foundation
import Models
import SwiftGraphQL

public extension Edge where T == Artist {
  static var selection: Selection<Edge<Artist>, Objects.ArtistEdge> =
    Selection<Edge<Artist>, Objects.ArtistEdge> {
    let node = try $0.node(selection: Artist.selection)
    let cursor = try $0.cursor()

    return Edge<Artist>(
      node: node,
      cursor: cursor
    )
  }
}

public extension Connection where T == Artist {
  static var selection: Selection<Connection<Artist>, Objects.ArtistConnection> =
    Selection<Connection<Artist>, Objects.ArtistConnection> {
    let edges = try $0.edges(selection: Edge<Artist>.selection.list)
    let pageInfo = try $0.pageInfo(selection: PageInfo.selection)
    let totalCount = try $0.totalCount()

    return Connection<Artist>(
      edges: edges,
      pageInfo: pageInfo,
      totalCount: totalCount
    )
  }
}

extension Artist {
  static var selection: Selection<Artist, Objects.Artist> = Selection<Artist, Objects.Artist> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()

    let name = try $0.name()
    let slug = try $0.slug()

    let storeURLString = try $0.storeUrl()
    let storeURL = storeURLString != nil ? URL(string: storeURLString!) : nil
    // The column is non-null; the GraphQL field is nullable only in the SDL.
    let commerceEnabled = try $0.commerceEnabled() ?? false

    let coverImage = try $0.coverImage(selection: MXImage.selection.nullable)
    let coverVideo = try $0.coverVideo(selection: MXVideo.selection.nullable)
    let songs = try $0.songs(selection: Song.selection.list)
    let isFollowing = try $0.isFollowing()

    return Artist(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      name: name,
      slug: slug,
      storeURL: storeURL,
      commerceEnabled: commerceEnabled,
      songs: songs,
      coverImage: coverImage,
      coverVideo: coverVideo,
      isFollowing: isFollowing
    )
  }

  static var discover: Selection<[Artist], Objects.Query> = Selection<[Artist], Objects.Query> {
    try $0.artists(selection: Artist.selection.list)
  }

  static func query(first: Int?, after: String?) -> Selection<Connection<Artist>, Objects.Query> {
    Selection<Connection<Artist>, Objects.Query> {
      try $0.artistsV2(
        after: OptionalArgument(absent: after),
        first: OptionalArgument(absent: first),
        selection: Connection<Artist>.selection
      )
    }
  }

  static func query(id: UUID) -> Selection<Artist?, Objects.Query> {
    Selection<Artist?, Objects.Query> {
      try $0.artist(id: OptionalArgument(present: id), selection: Artist.selection.nullable)
    }
  }

  static func query(artistSlug: String?, songSlug: String?, limit: Int? = nil) -> Selection<Artist?, Objects.Query> {
    let selection: Selection<Artist, Objects.Artist> = Selection<Artist, Objects.Artist> {
      let id = try $0.id()
      let createdAt = try $0.createdAt()
      let updatedAt = try $0.updatedAt()

      let name = try $0.name()
      let slug = try $0.slug()

      let storeURLString = try $0.storeUrl()
      let storeURL = storeURLString != nil ? URL(string: storeURLString!) : nil
      let commerceEnabled = try $0.commerceEnabled() ?? false

      let coverImage = try $0.coverImage(selection: MXImage.selection.nullable)
      let coverVideo = try $0.coverVideo(selection: MXVideo.selection.nullable)
      let songs = try $0.songs(limit: OptionalArgument(present: limit), slug: OptionalArgument(absent: songSlug), selection: Song.previewSelection.list)

      return Artist(
        id: id,
        createdAt: createdAt,
        updatedAt: updatedAt,
        name: name,
        slug: slug,
        storeURL: storeURL,
        commerceEnabled: commerceEnabled,
        songs: songs,
        coverImage: coverImage,
        coverVideo: coverVideo
      )
    }

    return Selection<Artist?, Objects.Query> {
      try $0.artist(
        slug: OptionalArgument(absent: artistSlug),
        selection: selection.nullable
      )
    }
  }
}
