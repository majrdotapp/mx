import Auth
import Helpers
import Models
import Navigation
import Persistence
import SwiftUI

public struct WhatsNewButton: View {
  @Environment(\.isEnabled) var isEnabled
  @ObservedObject var viewModel: ArtistViewModel
  @FetchRequest var fetchRequest: FetchedResults<FeedLastSeen>

  enum FeedState {
    case hasUpdates
    case hasUnreadUpdates
  }

  init(viewModel: ArtistViewModel) {
    self.viewModel = viewModel

    let artistID = viewModel.artist?.id ?? UUID()

    // Newest lastSeen first so `.first` is deterministic even if duplicate
    // rows from earlier builds are still on the device. The UUID must be
    // passed as-is — a uuidString never matches a Core Data UUID attribute.
    self._fetchRequest = FetchRequest<FeedLastSeen>(
      sortDescriptors: [SortDescriptor(\.lastSeen, order: .reverse)],
      predicate: NSPredicate(format: "artistID == %@", artistID as CVarArg)
    )
  }

  var feedHasUpdates: Bool {
    guard let lastUpdated = viewModel.feedLastUpdated() else {
      return false
    }

    guard let freshnessThreshold = Calendar.current.date(
      byAdding: .day,
      value: -1,
      to: .now
    ) else { return false }

    return lastUpdated > freshnessThreshold
  }

  var feedHasUnreadUpdates: Bool {
    guard let lastUpdated = viewModel.feedLastUpdated() else {
      return false
    }

    guard let lastSeen = fetchRequest.first?.lastSeen else {
      return feedHasUpdates
    }

    return lastUpdated > lastSeen
  }

  var color: Color {
    feedHasUnreadUpdates ? .green500 : Color(hex: 0xC2C2C2)
  }

  public var body: some View {
    Button {
      self.push(
        view: WhatsNewView(viewModel: viewModel)
      )
    } label: {
      VStack(spacing: 3) {
        Image(systemName: "bell")
          .resizable()
          .renderingMode(.template)
          .frame(width: 24, height: 26)
          .overlay {
            if feedHasUpdates {
              HStack {
                VStack {
                  Circle()
                    .fill(color)
                    .frame(width: 10, height: 10)
                    .padding(1)
                  Spacer()
                }
                Spacer()
              }
            }
          }
          .railChip()
        Text("What's New")
          .railLabel()
      }
      .padding(.horizontal, 12)
    }
  }
}

extension WhatsNewButton: HasRootNavigationController {}
