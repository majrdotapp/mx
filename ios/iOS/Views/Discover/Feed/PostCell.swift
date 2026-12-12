import Helpers
import Discover
import MediaPlayers
import Models
import SwiftUI
import UIKit

/// The collection view cell for one feed card. It hosts `FeedPostView` and
/// holds the card's video player, so the controller can start and stop it as
/// the cell comes and goes.
final class PostCell: UICollectionViewCell {
  private var hostingController: UIHostingController<AnyView>!
  private(set) var post: FeedPost?
  private(set) var player: VideoPlayer?

  override init(frame: CGRect) {
    super.init(frame: frame)
    contentView.backgroundColor = .black
    insetsLayoutMarginsFromSafeArea = false
    contentView.insetsLayoutMarginsFromSafeArea = false

    hostingController = UIHostingController(rootView: AnyView(Color.black))
    hostingController.view.backgroundColor = .black
    hostingController.view.frame = contentView.bounds
    hostingController.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    contentView.addSubview(hostingController.view)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("Interface Builder is not supported!")
  }

  func update(
    post: FeedPost,
    player: VideoPlayer?,
    onOpenSong: @escaping @MainActor () async -> Void,
    onOpenArtist: @escaping @MainActor () -> Void
  ) {
    if self.player !== player { self.player?.pause() }
    self.post = post
    self.player = player
    hostingController.rootView = AnyView(
      FeedPostView(post: post, player: player, onOpenSong: onOpenSong, onOpenArtist: onOpenArtist)
    )
  }

  /// The trailing slot. A winding hub while the next page loads. If that
  /// page failed, a still hub, one plain line, and a retry button.
  func showLoading(failed: Bool = false, onRetry: @escaping @MainActor () -> Void = {}) {
    player?.pause()
    post = nil
    player = nil
    hostingController.rootView = AnyView(LoadingSlot(failed: failed, onRetry: onRetry))
  }

  func play() { player?.play() }

  func pause() { player?.pause() }

  override func prepareForReuse() {
    super.prepareForReuse()
    player?.pause()
    player = nil
    post = nil
    hostingController.rootView = AnyView(Color.black)
  }
}

private struct LoadingSlot: View {
  let failed: Bool
  let onRetry: @MainActor () -> Void

  var body: some View {
    VStack(spacing: 18) {
      HubView(period: failed ? nil : Tape.windPeriod)
        .frame(width: 36, height: 36)
        .opacity(0.6)

      if failed {
        Text("Couldn't load more.")
          .font(.system(size: 15))
          .foregroundColor(Color(hex: 0xA0A0A8))
        Button(action: onRetry) {
          Text("Try again")
            .font(.system(size: 17, weight: .semibold))
            .foregroundColor(.black)
            .padding(.horizontal, 28)
            .frame(height: 52)
            .background(Capsule().fill(Color.mxAccent))
        }
        .buttonStyle(.plain)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Color.black)
    .ignoresSafeArea()
    .accessibilityElement(children: failed ? .contain : .ignore)
    .accessibilityLabel(failed ? "Couldn't load more" : "Loading more")
  }
}
