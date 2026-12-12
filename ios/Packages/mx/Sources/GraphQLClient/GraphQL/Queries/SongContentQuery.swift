import Foundation
import Models
import SwiftGraphQL

public extension SongContent {
  static var selection: Selection<SongContent, Objects.SongContent> =
    Selection<SongContent, Objects.SongContent> {
    let publishedAt = try $0.publishedAt()
    let tracks = try $0.tracks(selection: Track.selection.list)
    let lyrics = try $0.lyrics(selection: LyricSection.selection.list)

    let _posts = try $0.posts(selection: Post.selection.list).shuffled()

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

    let premiumPosts = try $0.premiumPosts(selection: Post.selection.list).shuffled()
    let premiumTracks = try $0.premiumTracks(selection: Track.selection.list)

    return SongContent(
      publishedAt: publishedAt,
      posts: posts,
      tracks: tracks,
      lyrics: lyrics,
      premiumPosts: premiumPosts,
      premiumTracks: premiumTracks
    )
  }
}
