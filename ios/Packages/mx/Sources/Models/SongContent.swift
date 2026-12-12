import Foundation

public struct SongContent: Codable, Equatable {
  public let publishedAt: Date
  public let posts: [Post]
  public let tracks: [Track]
  public let lyrics: [LyricSection]

  public let premiumPosts: [Post]
  public let premiumTracks: [Track]

  public init(publishedAt: Date, posts: [Post], tracks: [Track], lyrics: [LyricSection], premiumPosts: [Post], premiumTracks: [Track]) {
    self.publishedAt = publishedAt
    self.posts = posts
    self.tracks = tracks
    self.lyrics = lyrics
    self.premiumPosts = premiumPosts
    self.premiumTracks = premiumTracks
  }
}
