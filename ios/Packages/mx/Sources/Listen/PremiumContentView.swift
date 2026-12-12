import AVFoundation
import Models
import SwiftUI

struct PremiumContentView: View {
  @Environment(\.dismiss) private var dismiss
  var song: Song
  var posts: [Post]
  var tracks: [Track]
  var onSelect: (PremiumContent) -> Void
    
  func handleSelect(item: PremiumContent) {
    dismiss()
    onSelect(item)
  }

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 20) {
        ForEach(posts) { post in
          PremiumContentListItem(
            song: song,
            item: .post(post),
            title: post.title,
            updatedAt: song.updatedAt,
            imageURL: post.video?.poster.url ?? post.image?.url,
            isActive: false,
            // Owned by construction: premiumPosts/premiumTracks return only
            // paid items the listener may play. A song purchase grants no
            // per-item entitlement, so the item's own requiresPurchase is
            // true for a song owner and would ask them to buy it again.
            requiresPurchase: false,
            isOwned: true,
            onSelect: handleSelect
          )
        }

        Divider()

        ForEach(tracks) { track in
          PremiumContentListItem(
            song: song,
            item: .track(track),
            title: track.title,
            updatedAt: track.updatedAt,
            imageURL: song.coverImage?.url,
            isActive: false,
            // Owned by construction, as with posts above.
            requiresPurchase: false,
            isOwned: true,
            onSelect: handleSelect
          )
        }
      }.padding(20)
    }
    .padding(.top, 20)
  }
}
