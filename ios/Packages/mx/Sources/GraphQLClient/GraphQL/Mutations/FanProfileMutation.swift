import Combine
import Foundation
import Models
import SwiftGraphQL
 
public extension FanProfile {
  static func unfollowArtist(artist: Artist) -> Selection<FanProfile, Objects.Mutation> {
    Selection<FanProfile, Objects.Mutation> {
      try $0.unfollowArtist(
        artistId: artist.id,
        selection: FanProfile.selection
      )
    }
  }
  
  static func followArtist(artist: Artist) -> Selection<FanProfile, Objects.Mutation> {
    Selection<FanProfile, Objects.Mutation> {
      try $0.followArtist(
        artistId: artist.id,
        selection: FanProfile.selection
      )
    }
  }
  
  static func unfollowSong(song: Song) -> Selection<FanProfile, Objects.Mutation> {
    Selection<FanProfile, Objects.Mutation> {
      try $0.unfollowSong(
        songId: song.id,
        selection: FanProfile.selection
      )
    }
  }
  
  static func followSong(song: Song) -> Selection<FanProfile, Objects.Mutation> {
    Selection<FanProfile, Objects.Mutation> {
      try $0.followSong(
        songId: song.id,
        selection: FanProfile.selection
      )
    }
  }
  
  static func update(userID: String, birthday: Date?, email: String, location: String) -> Selection<FanProfile, Objects.Mutation> {
    Selection<FanProfile, Objects.Mutation> {
      try $0.updateFanProfile(
        input: InputObjects.UpdateFanProfileInput(
          birthday: ~birthday,
          email: ~email,
          location: ~location
        ),
        userId: userID,
        selection: FanProfile.selection
      )
    }
  }
}
