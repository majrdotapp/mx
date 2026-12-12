import Analytics
import AppCore
import Haptics
import Helpers
import Kingfisher
import Listen
import Models
import Navigation
import Persistence
import Purchasing
import SwiftUI

/// The artist profile: cover, Follow, What's New, Store, and the artist's
/// projects as one numbered list. Mockup: "Artist profile".
///
/// It opens from the left of the Discover feed (a right swipe, or a tap on
/// the artist's name), from Search, and from an `getmx.app/<artist>` link.
///
/// Data flow: the caller passes whatever artist it has. From the feed that is
/// a lean copy with no songs, so on appear this fetches the full artist by id
/// (`ArtistRepository.getArtist(id:)`), adopts it into `AppDataManager` so
/// follow state reads from one place, and draws the projects. Until then the
/// cover and name show from the lean copy.
struct ArtistProfileView: View {
  @Environment(\.safeAreaInsets) private var safeAreaInsets
  @ObservedObject private var appData = AppDataManager.shared
  @StateObject private var updates: ArtistViewModel

  @State private var artist: Artist
  @State private var isLoading: Bool
  @State private var didFail = false

  private static let secondaryText = Color(hex: 0xA0A0A8)
  private static let tertiaryText = Color(hex: 0x85858D)
  private static let rule = Color.white.opacity(0.08)
  private static let chipFill = Color.white.opacity(0.12)

  init(artist: Artist) {
    _artist = State(initialValue: artist)
    _isLoading = State(initialValue: artist.songs.isEmpty)
    _updates = StateObject(wrappedValue: ArtistViewModel(appData: .shared, haptics: Haptics.shared))
  }

  private var released: [Song] { artist.songs.filter { $0.status == .released } }
  private var unreleased: [Song] { artist.songs.filter { $0.status != .released } }
  private var projects: [Song] { released + unreleased }

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        header
        projectList
          .padding(.horizontal, 20)
          .padding(.top, 28)
          .padding(.bottom, safeAreaInsets.bottom + 24)
      }
    }
    .background(Color.black.ignoresSafeArea())
    .ignoresSafeArea(edges: .top)
    .overlay(alignment: .topLeading) { backButton }
    .task(id: artist.id) { await load() }
    .onAppear { updates.reset(artist: artist) }
  }

  // MARK: - Header

  private var header: some View {
    ZStack(alignment: .bottomLeading) {
      cover
        .frame(height: 330)
        .frame(maxWidth: .infinity)
        .clipped()
        .overlay(alignment: .bottom) {
          LinearGradient(colors: [.black, .black.opacity(0)], startPoint: .bottom, endPoint: .top)
            .frame(height: 180)
        }

      VStack(alignment: .leading, spacing: 14) {
        Text(artist.name)
          .font(.system(size: 40, weight: .bold))
          .tracking(-0.8)
          .foregroundColor(.white)
          .lineLimit(2)
          .minimumScaleFactor(0.5)
          .accessibilityAddTraits(.isHeader)

        actions
      }
      .padding(.horizontal, 20)
      .offset(y: 40)
    }
    .padding(.bottom, 40)
  }

  @ViewBuilder
  private var cover: some View {
    ZStack {
      Color(hex: 0x141416)
      if let url = artist.coverImage?.url {
        KFImage(url)
          .setProcessor(DownsamplingImageProcessor(size: CGSize(width: UIScreen.main.bounds.width, height: 330)))
          .scaleFactor(UIScreen.main.scale)
          .cacheOriginalImage()
          .resizable()
          .scaledToFill()
      }
    }
    .accessibilityHidden(true)
  }

  private var actions: some View {
    HStack(spacing: 10) {
      followButton

      if !updates.feedItems.isEmpty {
        Button {
          push(view: WhatsNewView(viewModel: updates))
        } label: {
          HStack(spacing: 8) {
            if hasFreshUpdates {
              Circle().fill(Color.mxAccent).frame(width: 7, height: 7)
            }
            Text("What's New")
          }
          .modifier(PillLabel(fill: Self.chipFill))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(hasFreshUpdates ? "What's New, updated today" : "What's New")
      }

      if let storeURL = artist.storeURL {
        Button {
          UIApplication.shared.open(storeURL)
        } label: {
          Text("Store").modifier(PillLabel(fill: Self.chipFill))
        }
        .buttonStyle(.plain)
      }

      shareButton
    }
  }

  /// The artist's public page. Artists share their own profile most, and
  /// each share is a free way in: the link opens this page in the app, or
  /// getmx.app for anyone without it.
  @ViewBuilder
  private var shareButton: some View {
    if let url = URL(string: "https://getmx.app/\(artist.slug)") {
      ShareLink(item: url, subject: Text(artist.name), message: Text("\(artist.name) on MX")) {
        Image(systemName: "square.and.arrow.up")
          .font(.system(size: 15, weight: .medium))
          .foregroundColor(.white)
          .frame(width: 40, height: 40)
          .background(Circle().fill(Self.chipFill))
      }
      .buttonStyle(.plain)
      .simultaneousGesture(TapGesture().onEnded {
        Analytics.capture(.artistShare, ["artist_id": artist.id.uuidString])
      })
      .accessibilityLabel("Share \(artist.name)")
    }
  }

  private var isFollowing: Bool { appData.isFollowing(artist: artist) }

  /// Teal when on: teal means "yours". Outlined when off.
  private var followButton: some View {
    Button {
      Haptics.shared.generate(.success)
      appData.toggleFollow(artist: artist)
    } label: {
      Text(isFollowing ? "Following" : "Follow")
        .font(.system(size: 15, weight: .semibold))
        .foregroundColor(isFollowing ? .black : .white)
        .padding(.horizontal, 18)
        .frame(minHeight: 40)
        .background(Capsule().fill(isFollowing ? Color.mxAccent : Color.clear))
        .overlay(Capsule().stroke(isFollowing ? Color.mxAccent : Color.white.opacity(0.5), lineWidth: 1))
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(isFollowing ? .isSelected : [])
  }

  private var hasFreshUpdates: Bool {
    guard let last = updates.feedLastUpdated(),
          let dayAgo = Calendar.current.date(byAdding: .day, value: -1, to: .now)
    else { return false }
    return last > dayAgo
  }

  // MARK: - Projects

  private var projectList: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline) {
        Text("PROJECTS")
          .font(.mono(11, relativeTo: .caption2))
          .tracking(1.3)
          .foregroundColor(Self.secondaryText)
        Spacer()
        if !projects.isEmpty {
          Text(projectSummary)
            .font(.mono(11, relativeTo: .caption2))
            .tracking(0.9)
            .foregroundColor(Self.tertiaryText)
        }
      }
      .padding(.bottom, 10)
      .overlay(alignment: .bottom) { Self.rule.frame(height: 1) }

      if isLoading {
        HubView(period: Tape.windPeriod)
          .frame(width: 28, height: 28)
          .frame(maxWidth: .infinity)
          .padding(.vertical, 32)
          // HubView hides itself as decoration; this wrapper is what
          // VoiceOver reads.
          .accessibilityElement()
          .accessibilityLabel("Loading projects")
      } else if projects.isEmpty {
        Text(didFail ? "Couldn't load projects. Pull back and try again." : "No projects yet.")
          .font(.system(size: 15))
          .foregroundColor(Self.secondaryText)
          .padding(.vertical, 24)
      } else {
        ForEach(Array(projects.enumerated()), id: \.element.id) { index, song in
          Button {
            open(song)
          } label: {
            ProjectRow(number: index + 1, song: song)
          }
          .buttonStyle(.plain)
          .overlay(alignment: .bottom) {
            if index < projects.count - 1 { Self.rule.frame(height: 1) }
          }
        }
      }
    }
  }

  private var projectSummary: String {
    let seconds = projects.reduce(0) { $0 + ProjectRow.seconds(of: $1) }
    let count = "\(projects.count)"
    return seconds > 0 ? "\(count) · \(ProjectRow.clock(seconds))" : count
  }

  // MARK: - Navigation

  private var backButton: some View {
    // The standard back chevron, as in the mockup. Fans read ‹ as "back"
    // wherever it sits; the left swipe still leaves the way the page came.
    Button {
      pop()
    } label: {
      Image(systemName: "chevron.left")
        .font(.system(size: 16, weight: .bold))
        .foregroundColor(.white)
        .frame(width: 44, height: 44)
        .background(Circle().fill(Color.white.opacity(0.14)))
    }
    .buttonStyle(.plain)
    .padding(.leading, 16)
    .padding(.top, safeAreaInsets.top + 6)
    .accessibilityLabel("Back")
  }

  private func open(_ song: Song) {
    appData.selectSong(song: song)
    push(
      view: Listen(artist: artist, song: song).purchaseOverlay(song: song),
      fullBleed: true
    )
  }

  private func load() async {
    guard let full = await appData.artistRepository.getArtist(id: artist.id) else {
      if artist.songs.isEmpty { didFail = true }
      isLoading = false
      return
    }
    appData.adopt(artist: full)
    artist = full
    isLoading = false
  }
}

extension ArtistProfileView: HasRootNavigationController {}

// MARK: - Row

/// One project, as a J-card line: number, cover with an owned notch, title,
/// track count and length, and what it costs you.
private struct ProjectRow: View {
  let number: Int
  let song: Song
  // Observed so the price replaces "Buy" once the store's products load.
  // Not private: a private stored property makes the memberwise init private.
  @ObservedObject var store = Store.shared

  private static let secondaryText = Color(hex: 0xA0A0A8)
  private static let tertiaryText = Color(hex: 0x85858D)

  private var isOwned: Bool { song.requiresEntitlement && song.userHasEntitlement == true }
  private var isUnreleased: Bool { song.status != .released }

  static func seconds(of song: Song) -> Int {
    song.tracks.reduce(0) { $0 + ($1.audio?.duration ?? 0) }
  }

  /// "22:40", or "1:24:10" past an hour.
  static func clock(_ seconds: Int) -> String {
    let h = seconds / 3600
    let m = (seconds % 3600) / 60
    let s = seconds % 60
    return h > 0
      ? String(format: "%d:%02d:%02d", h, m, s)
      : String(format: "%02d:%02d", m, s)
  }

  private var detail: String {
    let tracks = song.tracks.count
    let count = "\(tracks) TRACK\(tracks == 1 ? "" : "S")"
    if isUnreleased { return "UNRELEASED · \(count)" }
    let seconds = Self.seconds(of: song)
    return seconds > 0 ? "\(count) · \(Self.clock(seconds))" : count
  }

  var body: some View {
    HStack(spacing: 14) {
      Text(String(format: "%02d", number))
        .font(.mono(13, relativeTo: .footnote))
        .foregroundColor(Self.tertiaryText)
        .frame(width: 22, alignment: .leading)

      cover

      VStack(alignment: .leading, spacing: 4) {
        Text(song.title)
          .font(.system(size: 16, weight: .semibold))
          .foregroundColor(.white)
          .lineLimit(1)
        HStack(spacing: 6) {
          Text(detail)
            .font(.mono(11, relativeTo: .caption2))
            .tracking(0.6)
            .foregroundColor(Self.secondaryText)
          // Same signal as the feed card: there is more here to buy. Not for
          // an owner, whose song purchase already unlocks the extras.
          if song.hasPaidExtras, !isOwned {
            Text("+ EXTRAS")
              .font(.mono(11, weight: .medium, relativeTo: .caption2))
              .tracking(0.6)
              .foregroundColor(.mxAccent)
          }
        }
        .lineLimit(1)
      }
      .frame(maxWidth: .infinity, alignment: .leading)

      trailing
    }
    .padding(.vertical, 12)
    .contentShape(Rectangle())
    .accessibilityElement(children: .combine)
    .accessibilityHint("Opens the project.")
  }

  private var cover: some View {
    ZStack(alignment: .topTrailing) {
      Group {
        if let url = song.coverImage?.url {
          KFImage(url)
            .setProcessor(DownsamplingImageProcessor(size: CGSize(width: 52, height: 52)))
            .scaleFactor(UIScreen.main.scale)
            .resizable()
            .scaledToFill()
        } else {
          Color(hex: isUnreleased ? 0x1A1A1D : 0x2A2A2E)
        }
      }
      .frame(width: 52, height: 52)
      .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
      .overlay {
        if isUnreleased {
          RoundedRectangle(cornerRadius: 8, style: .continuous)
            .stroke(Color.white.opacity(0.25), style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
        }
      }

      // The owned notch: a teal tab on the cover's top edge, like the
      // write-protect tab on a tape you own.
      if isOwned {
        UnevenRoundedRectangle(bottomLeadingRadius: 2, bottomTrailingRadius: 2)
          .fill(Color.mxAccent)
          .frame(width: 12, height: 5)
          .padding(.trailing, 8)
          .accessibilityHidden(true)
      }
    }
  }

  @ViewBuilder
  private var trailing: some View {
    if isOwned {
      Text("OWNED")
        .font(.mono(11, relativeTo: .caption2))
        .tracking(1.1)
        .foregroundColor(.mxAccent)
    } else if song.requiresPurchase {
      HStack(spacing: 6) {
        Image(systemName: "lock.fill").font(.system(size: 11, weight: .semibold))
        // The storefront's own price, e.g. "$6.99". "Buy" until it loads.
        Text(store.displayPrice(for: song) ?? "Buy").font(.system(size: 14, weight: .semibold))
      }
      .foregroundColor(.mxAccent)
      .padding(.horizontal, 14)
      .frame(height: 32)
      .overlay(Capsule().stroke(Color.mxAccent, lineWidth: 1))
    } else {
      Text("FREE")
        .font(.mono(11, relativeTo: .caption2))
        .tracking(1.1)
        .foregroundColor(Self.secondaryText)
    }
  }
}

private struct PillLabel: ViewModifier {
  let fill: Color

  func body(content: Content) -> some View {
    content
      .font(.system(size: 15, weight: .medium))
      .foregroundColor(.white)
      .padding(.horizontal, 16)
      .frame(minHeight: 40)
      .background(Capsule().fill(fill))
  }
}
