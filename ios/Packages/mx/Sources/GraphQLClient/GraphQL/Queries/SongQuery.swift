import Foundation
import Models
import SwiftGraphQL

public extension Song {
  // Per-bucket cap on the feed's per-song content (server clamps at 100;
  // omitted = unbounded). 25 covers every consumer: the Gallery/Dial swipe
  // through posts one at a time (the image/video fan-out below multiplies
  // rendered items, so 25 posts is more than a session of swiping), the
  // player uses a handful of master tracks, TracksView lists alternates,
  // and the Extras sheet is a teaser list. No view shows a total count.
  // Ordering is deterministic server-side (posts takenAt desc, tracks
  // sortOrder asc), so the cap keeps the newest posts / first tracks.
  private static let contentLimit = 25

  // The cap is confined to the feed (Artist.selection fans this selection out
  // over every song, so the bound multiplies). The single-song queries below
  // use the uncapped variant: they are the deep-link recovery path — Routing
  // refreshes one song when a linked post is missing from the cached copy,
  // which must be able to fetch a post older than the capped window — and the
  // post-purchase refresh. One song's full content is cheap.
  static var selection: Selection<Song, Objects.Song> =
    makeSelection(limit: OptionalArgument(present: contentLimit))

  static var uncappedSelection: Selection<Song, Objects.Song> =
    makeSelection(limit: OptionalArgument())

  private static func makeSelection(
    limit: OptionalArgument<Int>
  ) -> Selection<Song, Objects.Song> { Selection<Song, Objects.Song> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    
    let artistID = try $0.artistId()
    
    let rawStatus = try $0.status()
    let status = SongStatus(rawValue: rawStatus.rawValue) ?? .draft
    
    let title = try $0.title()
    let slug = try $0.slug()
    let coverImage = try $0.coverImage(selection: MXImage.selection.nullable)
    let coverVideo = try $0.coverVideo(selection: MXVideo.selection.nullable)
    
    let price = try $0.price()
    let rawTier = try $0.tier()
    let tier = OfferTier(rawValue: rawTier.rawValue) ?? OfferTier.free
    let requiresEntitlement = try $0.requiresEntitlement()
    let userHasEntitlement = try $0.userHasEntitlement()
    let isFollowing = try $0.isFollowing()
    
    let releasedAt = try $0.releasedAt()
    
    let _posts = try $0.posts(limit: limit, selection: Post.selection.list).shuffled()
    
    // HACK:
    // This is a temporary fix for the fact that the API is
    // returning multiple images/videos per post
    let posts = _posts.reduce(into: [] as [Post]) { acc, post in
      for image in post.images {
        var newPost = post
        newPost.images = []
        newPost.image = image
        acc.append(newPost)
      }
      for video in post.videos {
        var newPost = post
        newPost.videos = []
        newPost.video = video
        acc.append(newPost)
      }
    }
    
    let _premiumPosts = try $0.premiumPosts(limit: limit, selection: Post.selection.list).shuffled()
    
    // HACK:
    // This is a temporary fix for the fact that the API is
    // returning multiple images/videos per post
    let premiumPosts = _premiumPosts.reduce(into: [] as [Post]) { acc, post in
      for image in post.images {
        var newPost = post
        newPost.images = []
        newPost.image = image
        acc.append(newPost)
      }
      for video in post.videos {
        var newPost = post
        newPost.videos = []
        newPost.video = video
        acc.append(newPost)
      }
    }
    
    let tracks = try $0.tracks(limit: limit, selection: Track.selection.list)
    let premiumTracks = try $0.premiumTracks(limit: limit, selection: Track.selection.list)
    let lyrics = try $0.lyrics(selection: LyricSection.selection.list)
    let isPromoted = false // try $0.isPromoted()
    let hasPaidExtras = try $0.hasPaidExtras()
    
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
      coverVideo: coverVideo,
      price: price,
      tier: tier,
      requiresEntitlement: requiresEntitlement,
      userHasEntitlement: userHasEntitlement,
      isFollowing: isFollowing,
      posts: posts,
      tracks: tracks,
      lyrics: lyrics,
      premiumPosts: premiumPosts,
      premiumTracks: premiumTracks,
      isPromoted: isPromoted,
      hasPaidExtras: hasPaidExtras
    )
  } }

  static var previewSelection: Selection<Song, Objects.Song> = Selection<Song, Objects.Song> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    let releasedAt = try $0.releasedAt()
    
    let artistID = try $0.artistId()
    
    let rawStatus = try $0.status()
    let status = SongStatus(rawValue: rawStatus.rawValue) ?? .draft
    
    let title = try $0.title()
    let slug = try $0.slug()
    let coverImage = try $0.coverImage(selection: MXImage.selection.nullable)
    let coverVideo = try $0.coverVideo(selection: MXVideo.selection.nullable)
    
    let preview = try $0.preview(selection: SongContent.selection.nullable)
    
    let price = try $0.price()
    let rawTier = try $0.tier()
    let tier = OfferTier(rawValue: rawTier.rawValue) ?? OfferTier.free
    let requiresEntitlement = try $0.requiresEntitlement()
    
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
      coverVideo: coverVideo,
      price: price,
      tier: tier,
      requiresEntitlement: requiresEntitlement,
      posts: preview?.posts ?? [],
      tracks: preview?.tracks ?? [],
      lyrics: preview?.lyrics ?? []
    )
  }
  
  static func query(id: UUID) -> Selection<Song?, Objects.Query> {
    Selection<Song?, Objects.Query> {
      try $0.song(id: OptionalArgument(present: id), selection: Song.uncappedSelection.nullable)
    }
  }
  
  static func query(artistSlug: String, songSlug: String) -> Selection<Song?, Objects.Query> {
    Selection<Song?, Objects.Query> {
      try $0.song(
        artistSlug: OptionalArgument(present: artistSlug),
        songSlug: OptionalArgument(present: songSlug),
        selection: Song.uncappedSelection.nullable
      )
    }
  }
}
