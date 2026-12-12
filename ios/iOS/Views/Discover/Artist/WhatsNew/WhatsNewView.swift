import AppCore
import CoreData
import Helpers
import Kingfisher
import Models
import Navigation
import Persistence
import SwiftUI
import UIKit

struct WhatsNewView: View {
  @ObservedObject var viewModel: ArtistViewModel
  var moc = PersistenceController.shared.container.viewContext

  func updateFeedLastSeen() {
    guard let artistID = viewModel.artist?.id else { return }

    // One FeedLastSeen row per artist. The UUID must be passed as-is —
    // a uuidString never matches a Core Data UUID attribute.
    let request = FeedLastSeen.fetchRequest()
    request.predicate = NSPredicate(format: "artistID == %@", artistID as CVarArg)
    request.sortDescriptors = [NSSortDescriptor(keyPath: \FeedLastSeen.lastSeen, ascending: false)]
    let existing = (try? moc.fetch(request)) ?? []

    // Update the newest row instead of inserting a duplicate; earlier builds
    // inserted on every appear, so drop any extra rows left on the device.
    let record = existing.first ?? FeedLastSeen(context: moc)
    record.artistID = artistID
    record.lastSeen = Date()
    for duplicate in existing.dropFirst() {
      moc.delete(duplicate)
    }

    do {
      try moc.save()
    } catch {
      print(error)
    }
  }

  var body: some View {
    ScrollView {
      Text("What’s New")
        .font(.system(size: 20, weight: .bold))
        .padding()
        .frame(maxWidth: .infinity, alignment: .center)

      LazyVStack(spacing: 32) {
        if viewModel.feedItems.isEmpty, !viewModel.feedPageLoadFailed {
          HubEmptyState("No updates yet.")
            .padding(.vertical, 48)
        }

        ForEach(viewModel.feedItems) { item in
          if let payload = item.payload {
            WhatsNewItemView(item: item, payload: payload)
              // Cursor pagination: reaching the last row pulls the next page
              // of older entries until Knock reports there are no more.
              .onAppear {
                viewModel.loadMoreFeedIfNeeded(currentItem: item)
              }
          }
        }

        // The row that asked for the failed page is still onscreen and will
        // not fire `onAppear` again, so without this the reader has no way
        // back to the older entries short of leaving and returning.
        if viewModel.feedPageLoadFailed {
          Button {
            viewModel.retryFeedPage()
          } label: {
            Text("Couldn’t load more. Tap to retry.")
              .font(.system(size: 14, weight: .medium))
              .foregroundStyle(.secondary)
              .frame(maxWidth: .infinity, alignment: .center)
              .padding(.vertical, 8)
          }
          .buttonStyle(.plain)
        }

        Divider()

        if let artist = viewModel.artist {
          Text("\(artist.name) joined on \(artist.createdAt.formatted(with: "MMMM d, yyyy"))")
            .font(.system(size: 14, weight: .medium))
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .center)
        }
      }
    }.onAppear {
      updateFeedLastSeen()
      viewModel.fetchFeed()
    }
  }
}

extension WhatsNewView: HasRootNavigationController {}
//
// #Preview {
//  WhatsNewView(artist: .fixture(), events: ProjectFeedEvent.fixtures())
// }
