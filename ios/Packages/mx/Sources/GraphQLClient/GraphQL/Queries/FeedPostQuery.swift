import Foundation
import Models
import SwiftGraphQL

// The Discover feed: `discoverPosts(seed:after:first:)`.
//
// The selections here are deliberately lean. A page of 10 posts that each
// carried the full Song (25 posts, 25 tracks, lyrics) and the full Artist (every
// song again) would be megabytes. The card only draws a title, a name and a
// cover, so that is all this asks for. Listen and the profile fetch the full
// records by id when the fan opens them.

extension Song {
  /// Enough of a song to title a card and key a later full fetch.
  static var feedSelection: Selection<Song, Objects.Song> = Selection<Song, Objects.Song> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    let releasedAt = try $0.releasedAt()
    let artistID = try $0.artistId()
    let rawStatus = try $0.status()
    let status = Song.SongStatus(rawValue: rawStatus.rawValue) ?? .draft
    let title = try $0.title()
    let slug = try $0.slug()
    let coverImage = try $0.coverImage(selection: MXImage.selection.nullable)
    let price = try $0.price()
    let rawTier = try $0.tier()
    let tier = OfferTier(rawValue: rawTier.rawValue) ?? OfferTier.free
    let requiresEntitlement = try $0.requiresEntitlement()
    let userHasEntitlement = try $0.userHasEntitlement()

    return Song(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      releasedAt: releasedAt,
      artistID: artistID,
      status: status,
      title: title,
      slug: slug,
      coverImage: coverImage,
      coverVideo: nil,
      price: price,
      tier: tier,
      requiresEntitlement: requiresEntitlement,
      userHasEntitlement: userHasEntitlement
    )
  }
}

extension Artist {
  /// Enough of an artist for the card's name row. No songs.
  static var feedSelection: Selection<Artist, Objects.Artist> = Selection<Artist, Objects.Artist> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    let name = try $0.name()
    let slug = try $0.slug()
    let storeURLString = try $0.storeUrl()
    let storeURL = storeURLString.flatMap { URL(string: $0) }
    let commerceEnabled = try $0.commerceEnabled() ?? false
    let coverImage = try $0.coverImage(selection: MXImage.selection.nullable)
    let isFollowing = try $0.isFollowing()

    return Artist(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      name: name,
      slug: slug,
      storeURL: storeURL,
      commerceEnabled: commerceEnabled,
      songs: [],
      coverImage: coverImage,
      coverVideo: nil,
      isFollowing: isFollowing
    )
  }
}

public extension FeedPost {
  /// A card, or nil when the server returned a post without an artist. The
  /// schema makes `artist` nullable; the eligibility filter should never let
  /// one through, but one bad row must drop a card, not fail the page.
  static var selection: Selection<FeedPost?, Objects.Post> = Selection<FeedPost?, Objects.Post> {
    // The post's own fields, as in Post.selection. Repeated here because a
    // selection cannot embed another selection on the same object type.
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    let takenAt = try $0.takenAt()
    let title = try $0.title()
    let caption = try $0.caption()
    let images = try $0.images(selection: MXImage.selection.list)
    let videos = try $0.videos(selection: MXVideo.selection.list)
    let price = try $0.price()
    let rawTier = try $0.tier()
    let requiresEntitlement = try $0.requiresEntitlement()
    let userHasEntitlement = try $0.userHasEntitlement()
    let post = Post(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      takenAt: takenAt,
      title: title,
      caption: caption,
      images: images,
      videos: videos,
      price: price,
      tier: OfferTier(rawValue: rawTier.rawValue) ?? .free,
      requiresEntitlement: requiresEntitlement,
      userHasEntitlement: userHasEntitlement
    )
    let song = try $0.song(selection: Song.feedSelection)
    // A second, aliased `song { hasPaidExtras }`: the catalogue fact the
    // tag needs, which no owned-content list can give.
    let hasExtras = try $0.song(selection: Objects.Song.hasPaidExtras())
    let artist = try $0.artist(selection: Artist.feedSelection.nullable)

    guard let artist else { return nil }
    return FeedPost(post: post, song: song, artist: artist, hasExtras: hasExtras)
  }

  static func discover(
    seed: Double,
    first: Int,
    after: String?
  ) -> Selection<Connection<FeedPost>, Objects.Query> {
    let edge = Selection<Edge<FeedPost>?, Objects.PostEdge> {
      let node = try $0.node(selection: FeedPost.selection)
      let cursor = try $0.cursor()
      return node.map { Edge(node: $0, cursor: cursor) }
    }

    let connection = Selection<Connection<FeedPost>, Objects.PostConnection> {
      let edges = try $0.edges(selection: edge.list)
      let pageInfo = try $0.pageInfo(selection: PageInfo.selection)
      let totalCount = try $0.totalCount()
      return Connection(edges: edges.compactMap { $0 }, pageInfo: pageInfo, totalCount: totalCount)
    }

    return Selection<Connection<FeedPost>, Objects.Query> {
      try $0.discoverPosts(
        after: OptionalArgument(absent: after),
        first: OptionalArgument(present: first),
        seed: seed,
        selection: connection
      )
    }
  }
}
