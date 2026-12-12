import Analytics
import Discover
import Helpers
import Kingfisher
import MediaPlayers
import Models
import Purchasing
import SwiftUI

/// One full-screen card in the Discover feed: an artist's post with its song
/// over it. Mockup: "Feed · B: swipe to the artist".
///
/// The card draws and reports taps. It does not navigate: `onOpenSong` and
/// `onOpenArtist` go up to DiscoverView, which owns the navigation stack.
struct FeedPostView: View {
  let post: FeedPost
  let player: VideoPlayer?
  let onOpenSong: @MainActor () async -> Void
  let onOpenArtist: @MainActor () -> Void

  @Environment(\.safeAreaInsets) private var safeAreaInsets
  @ObservedObject private var audioManager = AudioManager.shared
  // Observed so the price appears once the store's products load.
  @ObservedObject private var store = Store.shared
  @State private var photoIndex = 0
  @State private var isOpeningSong = false

  private static let secondaryText = Color(hex: 0xA0A0A8)
  private static let tertiaryText = Color(hex: 0xC7C7CC)
  private static let chipFill = Color.white.opacity(0.14)

  private var images: [MXImage] {
    if case let .images(images) = post.media { return images }
    return []
  }

  private var stillURL: URL? {
    if let image = images[safe: photoIndex] { return image.url }
    return post.posterImage?.url
  }

  var body: some View {
    GeometryReader { proxy in
      ZStack(alignment: .bottomLeading) {
        media(size: proxy.size)

        LinearGradient(
          colors: [.black.opacity(0.92), .black.opacity(0)],
          startPoint: .bottom,
          endPoint: .top
        )
        .frame(height: min(420, proxy.size.height * 0.5))
        .allowsHitTesting(false)

        if images.count > 1 {
          photoSegments
            .frame(maxHeight: .infinity, alignment: .top)
            .padding(.top, safeAreaInsets.top + 58)
            .padding(.horizontal, 16)
            .allowsHitTesting(false)
        }

        edgeTabs
          .frame(maxHeight: .infinity, alignment: .center)

        details
          .padding(.horizontal, 20)
          .padding(.bottom, max(safeAreaInsets.bottom, 20) + 24)
      }
      .frame(width: proxy.size.width, height: proxy.size.height)
    }
    .background(Color.black)
    .ignoresSafeArea()
    .onChange(of: post.id) { _ in photoIndex = 0 }
  }

  // MARK: - Media

  @ViewBuilder
  private func media(size: CGSize) -> some View {
    ZStack {
      Color(hex: 0x141416)

      if let stillURL {
        KFImage(stillURL)
          // Full-screen and not zoomable: decoding past the screen buys nothing.
          .setProcessor(DownsamplingImageProcessor(size: UIScreen.main.bounds.size))
          .scaleFactor(UIScreen.main.scale)
          .cacheOriginalImage()
          .resizable()
          .scaledToFill()
          .frame(width: size.width, height: size.height)
          .clipped()
      }

      if let player {
        FeedVideo(player: player)
          .frame(width: size.width, height: size.height)
      }
    }
    .frame(width: size.width, height: size.height)
    .contentShape(Rectangle())
    .onTapGesture {
      // Photos advance by tap, as in the mockup. A single photo or a video
      // ignores the tap, so a stray touch never changes anything.
      guard images.count > 1 else { return }
      photoIndex = (photoIndex + 1) % images.count
    }
    .accessibilityElement()
    .accessibilityLabel(mediaLabel)
    .accessibilityAddTraits(images.count > 1 ? .isButton : [])
    .accessibilityHint(images.count > 1 ? "Shows the next photo." : "")
  }

  private var mediaLabel: String {
    switch post.media {
    case .video: return "Video from \(post.artist.name)"
    case .images where images.count > 1: return "Photo \(photoIndex + 1) of \(images.count) from \(post.artist.name)"
    case .images, .none: return "Photo from \(post.artist.name)"
    }
  }

  private var photoSegments: some View {
    HStack(spacing: 4) {
      ForEach(images.indices, id: \.self) { index in
        Capsule()
          .fill(index <= photoIndex ? Color.white : Color.white.opacity(0.3))
          .frame(height: 3)
      }
    }
  }

  // MARK: - Edge tabs

  /// The two swipe targets, drawn at the edges they open from. Tapping one
  /// does what the swipe does, for anyone who never swipes.
  private var edgeTabs: some View {
    HStack {
      edgeTab(label: "ARTIST", systemImage: "chevron.left", edge: .leading) {
        onOpenArtist()
      }
      .accessibilityLabel("Open the artist, \(post.artist.name)")

      Spacer()

      edgeTab(label: "SONG", systemImage: "chevron.right", edge: .trailing) {
        Task { await openSong() }
      }
      .accessibilityLabel("Open the song, \(post.song.title)")
    }
  }

  private func edgeTab(
    label: String,
    systemImage: String,
    edge: HorizontalEdge,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      VStack(spacing: 6) {
        Image(systemName: systemImage)
          .font(.system(size: 13, weight: .bold))
          .foregroundColor(.white)
        Text(label)
          .font(.mono(9, relativeTo: .caption2))
          .tracking(0.9)
          .foregroundColor(Self.tertiaryText)
          .fixedSize()
          .rotationEffect(.degrees(edge == .leading ? -90 : 90))
          .frame(width: 12, height: 44)
      }
      .frame(width: 30, height: 96)
      .background(
        UnevenRoundedRectangle(
          topLeadingRadius: edge == .trailing ? 15 : 0,
          bottomLeadingRadius: edge == .trailing ? 15 : 0,
          bottomTrailingRadius: edge == .leading ? 15 : 0,
          topTrailingRadius: edge == .leading ? 15 : 0
        )
        .fill(Self.chipFill)
      )
      // The visible tab is 30pt; the tap target is 44pt.
      .padding(edge == .leading ? .trailing : .leading, 14)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
  }

  // MARK: - Details

  private var details: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack(spacing: 8) {
        Text(FeedLabels.kind(for: post, photoIndex: photoIndex))
          .font(.mono(11, relativeTo: .caption2))
          .tracking(1.1)
          .foregroundColor(Self.secondaryText)
          .lineLimit(1)
        tag
      }

      Button(action: onOpenArtist) {
        HStack(spacing: 10) {
          avatar
          Text(post.artist.name)
            .font(.system(size: 17, weight: .semibold))
            .foregroundColor(.white)
            .lineLimit(1)
          Image(systemName: "chevron.right")
            .font(.system(size: 12, weight: .bold))
            .foregroundColor(Self.tertiaryText)
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel(post.artist.name)
      .accessibilityHint("Opens the artist.")

      Text(post.song.title)
        .font(.system(size: 36, weight: .bold))
        .tracking(-0.7)
        .foregroundColor(.white)
        .lineLimit(2)
        .minimumScaleFactor(0.5)
        .accessibilityAddTraits(.isHeader)

      HStack(spacing: 12) {
        listenButton
        if player != nil { muteButton }
        shareButton
      }
      .padding(.top, 4)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder
  private var avatar: some View {
    let shape = Circle()
    Group {
      if let url = post.artist.coverImage?.url {
        KFImage(url)
          .setProcessor(DownsamplingImageProcessor(size: CGSize(width: 36, height: 36)))
          .scaleFactor(UIScreen.main.scale)
          .resizable()
          .scaledToFill()
      } else {
        Color(hex: 0x3A3A40)
      }
    }
    .frame(width: 36, height: 36)
    .clipShape(shape)
    .overlay(shape.stroke(Color.white.opacity(0.25), lineWidth: 1))
    .accessibilityHidden(true)
  }

  private var listenButton: some View {
    Button {
      Task { await openSong() }
    } label: {
      HStack(spacing: 10) {
        // While the full song loads, the hub winds: the brand's "working".
        if isOpeningSong {
          HubView(period: Tape.windPeriod)
            .colorMultiply(.black)
            .frame(width: 16, height: 16)
        } else {
          Image(systemName: "play.fill")
            .font(.system(size: 14))
        }
        Text("Listen")
          .font(.system(size: 17, weight: .semibold))
      }
      .foregroundColor(.black)
      .padding(.horizontal, 28)
      .frame(height: 52)
      .background(Capsule().fill(Color.mxAccent))
    }
    .buttonStyle(.plain)
    .disabled(isOpeningSong)
    .accessibilityLabel(isOpeningSong ? "Listen, loading" : "Listen to \(post.song.title)")
  }

  private var muteButton: some View {
    Button {
      audioManager.isOverlayMuted.toggle()
    } label: {
      Image(systemName: audioManager.isOverlayMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
        .font(.system(size: 18))
        .foregroundColor(.white)
        .frame(width: 52, height: 52)
        .background(Circle().fill(Self.chipFill))
    }
    .buttonStyle(.plain)
    .accessibilityLabel(audioManager.isOverlayMuted ? "Turn sound on" : "Turn sound off")
  }

  // MARK: - Commerce tag

  /// What the song means for the fan's wallet, in the card's mono voice:
  /// OWNED (teal), a locked price, or + EXTRAS. Nothing for a free song with
  /// no extras. Teal means "yours / go", so every tag is teal.
  @ViewBuilder
  private var tag: some View {
    switch FeedLabels.tag(for: post) {
    case .owned:
      Text("OWNED")
        .font(.mono(11, weight: .medium, relativeTo: .caption2))
        .tracking(1.1)
        .foregroundColor(.mxAccent)
        .accessibilityLabel("Owned")
    case .locked:
      let price = store.displayPrice(for: post.song)
      HStack(spacing: 4) {
        Image(systemName: "lock.fill").font(.system(size: 9, weight: .semibold))
        Text(price ?? "PAID")
          .font(.mono(11, weight: .medium, relativeTo: .caption2))
          .tracking(0.6)
      }
      .modifier(TagChip())
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(price.map { "Paid project, \($0)" } ?? "Paid project")
    case .extras:
      Text("+ EXTRAS")
        .font(.mono(11, weight: .medium, relativeTo: .caption2))
        .tracking(1.1)
        .modifier(TagChip())
        .accessibilityLabel("Has paid extras")
    case .none:
      EmptyView()
    }
  }

  // MARK: - Share

  /// Shares the post's own link. In the app it opens this post's gallery; for
  /// anyone without the app, the App Clip opens its song.
  @ViewBuilder
  private var shareButton: some View {
    if let url = post.shareURL {
      ShareLink(
        item: url,
        subject: Text(post.song.title),
        message: Text("\(post.artist.name) — \(post.song.title) on MX")
      ) {
        Image(systemName: "square.and.arrow.up")
          .font(.system(size: 18))
          .foregroundColor(.white)
          .frame(width: 52, height: 52)
          .background(Circle().fill(Self.chipFill))
      }
      .buttonStyle(.plain)
      .simultaneousGesture(TapGesture().onEnded {
        Analytics.capture(.feedSharePost, [
          "post_id": post.id.uuidString,
          "artist_id": post.artist.id.uuidString,
          "song_id": post.song.id.uuidString,
        ])
      })
      .accessibilityLabel("Share this post")
    }
  }

  private func openSong() async {
    guard !isOpeningSong else { return }
    isOpeningSong = true
    await onOpenSong()
    isOpeningSong = false
  }
}

/// A teal outlined capsule for a tag that asks for money or points at more.
private struct TagChip: ViewModifier {
  func body(content: Content) -> some View {
    content
      .foregroundColor(.mxAccent)
      .padding(.horizontal, 8)
      .frame(height: 20)
      .overlay(Capsule().stroke(Color.mxAccent, lineWidth: 1))
  }
}

/// The post's video, faded in once it can play so the poster still shows
/// until then.
private struct FeedVideo: View {
  @ObservedObject var player: VideoPlayer

  var body: some View {
    PlayerViewControllerRepresented(player: player, hideSpinner: true)
      .opacity(player.isReady ? 1 : 0)
      .animation(.linear(duration: 0.3), value: player.isReady)
      .allowsHitTesting(false)
  }
}
