import AppCore
import Models
import SwiftUI

struct PurchaseOverlayView<Content: View>: View {
  @ObservedObject var appData: AppDataManager = .shared
  var song: Song?
  var content: () -> Content

  // The captured value freezes purchase state at push time — a purchase made
  // through this very overlay refreshes AppDataManager, not the pushed
  // view's stored Song. Resolve the LIVE song by id so the overlay lifts
  // the moment the refresh lands; fall back to the captured value only when
  // the feed doesn't hold it.
  var liveSong: Song? {
    guard let song else { return nil }
    if let fromFeed = appData.artists.lazy.flatMap(\.songs).first(where: { $0.id == song.id }) {
      return fromFeed
    }
    if appData.currentSong?.id == song.id {
      return appData.currentSong
    }
    return song
  }

  var requiresPurchase: Bool {
    liveSong?.requiresPurchase ?? false
  }

  var overlay: some View {
    Group {
      Rectangle()
        .fill(Color.white.opacity(0))
        .allowsHitTesting(false)

      VStack {
        Spacer()
        HStack {
          Spacer()
          PurchaseButton(song: liveSong)
          Spacer()
        }

        Spacer()
      }
    }
  }

  var body: some View {
    GeometryReader { _ in
      ZStack {
        content()
          .saturation(requiresPurchase ? 0 : 1)
          .disabled(requiresPurchase)
          .blur(radius: requiresPurchase ? 5 : 0)
          .animation(.default, value: requiresPurchase)

        if requiresPurchase {
          overlay
        }
      }
    }
  }
}

struct PurchaseOverlay: ViewModifier {
  var song: Song?

  func body(content: Content) -> some View {
    PurchaseOverlayView(song: song) {
      content
    }
  }
}

public extension View {
  // Public: this is the paywall. Every path that shows a Listen or Gallery
  // view — in-app or via Routing's deep links — must apply it, so it lives
  // here in the package rather than in the app target.
  func purchaseOverlay(song: Song?) -> some View {
    modifier(PurchaseOverlay(song: song))
  }
}
