import AppCore
import Configuration
import Haptics
import Helpers
import Models
import SwiftUI

struct FollowSongButton: View {
  @ObservedObject var appData = AppDataManager.shared
  var haptics = Haptics.shared
  var song: Song

  func handleFollow(song: Song) {
    haptics.generate(.success)
    appData.toggleFollow(song: song)
  }

  var followingButton: some View {
    Button {
      Task {
        handleFollow(song: song)
      }
    } label: {
      HStack {
        Image(systemName: "checkmark.circle")
        Text("Following")
          .font(.system(size: 18, weight: .bold))
      }.foregroundColor(.white)
    }
    .buttonStyle(.plain)
    .padding(.vertical, 2)
    .padding(.horizontal, 20)
  }

  var followButton: some View {
    Button {
      Task {
        handleFollow(song: song)
      }
    } label: {
      HStack {
        Image(systemName: "plus.circle")
        Text("Follow")
          .font(.system(size: 18, weight: .bold))
      }
    }
    .buttonStyle(.thinAccent)
  }

  var body: some View {
    if appData.isFollowing(song: song) {
      followingButton
    } else {
      followButton
    }
  }
}
