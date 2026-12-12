import AdaptiveSheet
import Analytics
import AppCore
import AVFoundation
import Configuration
import Dial
import Gallery
import Haptics
import Helpers
import Kingfisher
import Lyrics
import MediaPlayers
import Models
import Navigation
import ShareSheetView
import SwiftUI

public struct Listen: View, Equatable {
  @ObservedObject var appData = AppDataManager.shared
  @ObservedObject var audioManager: AudioManager = .shared
  @StateObject private var player: MainAudioPlayer
  @State var isShareSheetPresented = false
  @State var isAltTracksSheetPresented = false
  @State var isPremiumContentSheetPresented = false
  @State var isZooming = false
  @State var selectedPremiumContent: PremiumContent?
  @State var hasAppeared = false
  /// The position a finger is scrubbing to, by title or by reel; nil otherwise.
  @State private var scrubSeconds: Double?
  /// The reel hint shows until the listener turns a reel once.
  @AppStorage("hasTurnedReel") private var hasTurnedReel = false

  var currentTrackID: UUID?
  var currentPostID: UUID?

  @State public var autoplay: Bool

  var artist: Artist
  var song: Song

  // Compact-height screens (iPhone SE class) were already tight before the
  // labeled rail; charge this PR's additions (label spacing, the now-playing
  // reserve) to regular-height screens only, so compact devices lay out as
  // they did before this branch.
  private var isCompactHeight: Bool { ScreenMetrics.isCompactHeight }

  private var hasExtras: Bool { !song.premiumPosts.isEmpty || !song.premiumTracks.isEmpty }

  /// Every track the listener can play, as one numbered mix.
  private var mix: [MixEntry] { Mix.entries(tracks: song.tracks, premiumTracks: song.premiumTracks) }

  // Floor for the space above the rail. When the screen has height to
  // spare, the rail's inner Spacer takes all of it, so the top chip sits as
  // low as the layout below it allows and this floor never moves it. The
  // floor only decides when the layout runs out of room: a larger floor
  // pushes the player controls off the bottom sooner. Clipped controls cost
  // the listener more than a rail that rises toward the now-playing button,
  // which SceneDelegate pins at the trailing end of the header row, 3pt under
  // the safe-area top (bottom edge at y=109 on an 874pt iPhone 17 Pro).
  private var railTopReserve: CGFloat {
    if isCompactHeight {
      // With Extras the compact rail needs every point, so it gets no floor.
      // The shorter five-chip rail keeps the 56 tuned on an SE simulator.
      return hasExtras ? 0 : 56
    }
    // 64pt fits the five-chip rail and the player controls on any screen
    // 846pt or taller.
    return 64
  }

  // Extras adds a sixth chip: one 77pt chip-and-gap pitch more than the
  // five-chip rail. At regular spacing that rail needs about 923pt of
  // screen, so on most iPhones it pushes the player controls off the
  // bottom. Dense spacing gives back more than that pitch, so six chips fit
  // wherever five do. Compact screens keep their own spacing.
  private var isDenseRail: Bool {
    hasExtras && !isCompactHeight
  }

  var shareLink: URL? {
    // Genuinely optional: a slug with URL-hostile characters yields nil and
    // the Share chip simply doesn't render, instead of crashing here.
    return URL(string: "https://getmx.app/\(artist.slug)/\(song.slug)")
  }

  public init(artist: Artist, song: Song, autoplay: Bool = false, currentTrackID: UUID? = nil, currentPostID: UUID? = nil) {
    print("Listen init currentPostID: \(currentPostID) currentTrackID: \(currentTrackID)")
    let audioManager = AudioManager.shared

    self.artist = artist
    self.song = song
    _autoplay = State(wrappedValue: autoplay)

    if audioManager.mainAudioPlayer?.artist == artist && audioManager.mainAudioPlayer?.song == song {
      _player = StateObject(
        wrappedValue: audioManager.mainAudioPlayer!
      )
    } else {
      _player = StateObject(
        wrappedValue:
        MainAudioPlayer(artist: artist, song: song)
      )
    }

    self.currentPostID = currentPostID
    self.currentTrackID = currentTrackID
  }

  public var body: some View {
    VStack(alignment: .trailing, spacing: 0) {
      VStack(alignment: .trailing, spacing: isCompactHeight ? 16 : (isDenseRail ? 12 : 32)) {
        Spacer()
        VStack(spacing: isCompactHeight ? 2 : (isDenseRail ? 6 : 14)) {
          if hasExtras {
            Button {
              isPremiumContentSheetPresented.toggle()
            } label: {
              VStack(spacing: 3) {
                Image("Tote")
                  .resizable()
                  .renderingMode(.template)
                  .frame(width: 26, height: 26)
                  .railChip()
                Text("Extras")
                  .railLabel()
              }
            }
            .adaptiveSheet(
              isPresented: $isPremiumContentSheetPresented,
              onDismiss: {
                switch selectedPremiumContent {
                case .post(let post):
                  // This screen's own artist/song — not the app-wide selection,
                  // which the Discover feed can leave pointing at a different card.
                  self.replace(with: Listen(
                    artist: artist,
                    song: song,
                    currentPostID: post.id
                  ))

                case .track(let track):

                  Analytics.capture(
                    .alternativeTrackSelected,
                    [
                      "track_title": track.title,
                      "artist_name": artist.name,
                      "song_title": song.title
                    ]
                  )

                  self.replace(with: Listen(
                    artist: artist,
                    song: song,
                    currentTrackID: track.id
                  ))

                case .none:
                  break
                }
                self.selectedPremiumContent = nil
              }
            ) {
              PremiumContentView(
                song: song,
                posts: song.premiumPosts,
                tracks: song.premiumTracks,
                onSelect: { item in
                  self.selectedPremiumContent = item
                }
              ).environmentObject(appData)
            }
          }

          Button {
            self.push(
              view: DialView(posts: song.posts ?? []).ignoresSafeArea(),
              fullBleed: true
            )
          } label: {
            VStack(spacing: 3) {
              Image("Gauge")
                .resizable()
                .renderingMode(.template)
                .frame(width: 26, height: 26)
                .railChip()
              Text("Dial")
                .railLabel()
            }
          }

          Button {
            self.push(
              view: GalleryView(posts: song.posts ?? []).ignoresSafeArea(),
              fullBleed: true
            )
          } label: {
            VStack(spacing: 3) {
              Image("Photo")
                .resizable()
                .renderingMode(.template)
                .frame(width: 26, height: 26)
                .railChip()
              Text("Camera Roll")
                .railLabel()
            }
          }

          Button {
            self.push(
              view: LyricsView(song: song).ignoresSafeArea(),
              fullBleed: true
            )
          } label: {
            VStack(spacing: 3) {
              Image("Pages")
                .resizable()
                .renderingMode(.template)
                .frame(width: 26, height: 26)
                .railChip()
              Text("Lyrics")
                .railLabel()
            }
          }

          Button {
            isAltTracksSheetPresented.toggle()
          } label: {
            VStack(spacing: 3) {
              Image("Waveform")
                .resizable()
                .renderingMode(.template)
                .frame(width: 26, height: 26)
                .railChip()
              Text("Tracks")
                .railLabel()
            }
          }
          .adaptiveSheet(
            isPresented: $isAltTracksSheetPresented
          ) {
            TracksView(
              artistName: artist.name,
              songTitle: song.title,
              mix: mix
            ).environmentObject(player)
          }
        }.padding(.bottom, isCompactHeight ? 8 : (isDenseRail ? 8 : 20))

        if shareLink != nil {
          Button {
            isShareSheetPresented.toggle()
          } label: {
            VStack(spacing: 3) {
              Image("Share")
                .font(.system(size: 26, weight: .semibold))
                .railChip()
              Text("Share")
                .railLabel()
            }
          }
        }
      }
      .glassRail()
      // A floor only; see railTopReserve.
      .padding(.top, railTopReserve)
      .padding(.trailing, 12)
      .padding(.bottom, isDenseRail ? 16 : 32)
      .adaptiveSheet(
        isPresented: $isShareSheetPresented
      ) {
        ShareSheetView(
          activityItems: [shareLink!],
          callback: { _, _, _, _ in
            isShareSheetPresented = false
          }
        )
      }

      Spacer()

      VStack {
        HStack {
          Spacer()
          FollowSongButton(song: song)
          Spacer()
        }

        Text("Last updated on \(artist.updatedAt.formatted(with: "MMM d yyyy 'at' h:mm a"))")
          .font(.system(size: 16))
          .foregroundColor(.white)
          .shadow(color: .black, radius: 0.5)
          .opacity(0.8)
      }.padding(.bottom, 6)

      VStack(spacing: isCompactHeight ? 6 : 10) {
        ProgressIndicator(
          songTitle: song.title,
          currentProgress: player.scrubberPosition,
          scrubProgress: scrubProgress,
          duration: durationSeconds,
          onScrubChanged: { progress in
            scrubSeconds = progress.map { $0 * (durationSeconds ?? 0) }
          },
          onSeek: player.seek,
          onStep: { step in
            if step > 0 { player.seekForward() } else { player.seekBackward() }
          }
        )
        .padding(.horizontal, 5)

        counterRow

        CassetteDeck(
          progress: scrubProgress ?? player.scrubberPosition,
          position: scrubSeconds ?? (player.elapsedTime?.seconds ?? 0),
          duration: durationSeconds ?? 0,
          isPlaying: player.isPlaying,
          isWaiting: player.isWaiting,
          onTogglePlay: togglePlay,
          onScrub: { seconds in scrubSeconds = seconds },
          onScrubEnd: { seconds in
            if let durationSeconds { player.seek(seconds / durationSeconds) }
            hasTurnedReel = true
            // Hold the scrubbed position a beat, as the title scrubber does,
            // so the reels don't flick back before the seek lands.
            Task {
              try? await Task.sleep(nanoseconds: 250_000_000)
              scrubSeconds = nil
            }
          }
        )
        .padding(.horizontal, 6)

        if !hasTurnedReel && !isCompactHeight {
          Text("TURN EITHER REEL TO SCRUB")
            .font(.mono(10))
            .kerning(0.8)
            .foregroundColor(.white.opacity(0.55))
        }
      }
      .padding(.top, 12)
      .padding(.horizontal, 12)
      // Clears the home indicator: this screen ignores the safe area.
      .padding(.bottom, isCompactHeight ? 12 : 28)
      .glassPanel(cornerRadius: 25)
      .overlay(alignment: .top) { scrubReadout }
      .padding(.horizontal, 6)
    }
    .background {
      if let imageURL = song.coverImage?.url {
        KFImage(imageURL)
          .resizable()
          .scaledToFill()
          .frame(width: UIScreen.main.bounds.width, height: UIScreen.main.bounds.height)
          .zoomable(minimumScale: 0.5, maximumScale: 5.0, isZooming: $isZooming)
          .clipped()
          .shadow(color: Color(hex: 0x000000, alpha: 0.55), radius: 3, x: 0, y: 2)
          .ignoresSafeArea()
          .overlay {
            // The glass rail carries its own legibility on iOS 26; the edge
            // scrim only exists to keep bare icons readable before that.
            if #unavailable(iOS 26.0) {
              HStack {
                Spacer()

                LinearGradient(
                  gradient: Gradient(
                    colors: [Color(hex: 0x000000, alpha: 0.4), Color(hex: 0x000000, alpha: 0.01)]
                  ),
                  startPoint: .trailing,
                  endPoint: .leading
                ).frame(width: 70)
              }
            }
          }
      }
    }
    .ignoresSafeArea()
    .onDisappear {
      // A newer Listen may already have claimed the slot; only clear our own.
      if audioManager.foregroundSongID == song.id {
        audioManager.foregroundSongID = nil
      }
    }
    .onAppear {
      print("Listen onAppear")
      audioManager.foregroundSongID = song.id
      Task { await appData.pretchPosts(song: song) }

      if self.hasAppeared == false {
        self.hasAppeared = true

        if let currentTrackID = currentTrackID,
           // An Extras pick is a premium track, which song.tracks lacks when
           // the listener bought the song rather than the track.
           let track = mix.first(where: { $0.id == currentTrackID })?.track,
           let audioURL = track.audio?.url
        {
          print("playing track: \(track.title)")
          if player.isCurrentItem(AVPlayerItem(url: audioURL)) {
            player.play()
          } else {
            player.playItem(with: audioURL)
          }
        }

        if let currentPostID = currentPostID,
           let post = song.posts.first(where: { $0.id == currentPostID })
        {
          push(
            view: GalleryView(posts: song.posts, currentPostID: post.id)
              .ignoresSafeArea(),
            fullBleed: true
          )
        }
      }

      if self.autoplay {
        player.play()
        // only autoplay initially
        self.autoplay = false
      }
    }
    .environmentObject(player)
  }

  private var durationSeconds: Double? {
    guard let seconds = player.duration?.seconds, seconds.isFinite, seconds > 0 else { return nil }
    return seconds
  }

  private var scrubProgress: Double? {
    guard let scrubSeconds, let durationSeconds else { return nil }
    return scrubSeconds / durationSeconds
  }

  private func togglePlay() {
    if player.isPlaying || player.isWaiting {
      Haptics.shared.tick()
      player.pause()
    } else {
      Haptics.shared.generate(.success)
      player.play()
    }
  }

  /// Elapsed, the track stepper, and remaining, on one line under the title.
  private var counterRow: some View {
    let elapsed = scrubSeconds ?? player.elapsedTime?.seconds
    let remaining = durationSeconds.map { $0 - (elapsed ?? 0) }

    return HStack(spacing: 0) {
      Text(player.formatTimestamp(elapsed ?? 0))
        .frame(maxWidth: .infinity, alignment: .leading)

      if mix.count > 1 {
        HStack(spacing: 0) {
          Button { step(-1) } label: {
            Image(systemName: "chevron.left")
              .font(.system(size: 12, weight: .bold))
              .frame(width: 36, height: 30)
          }
          .accessibilityLabel("Previous track")

          // Full width first: elapsed and remaining share what is left, and
          // "02/25 · COMMENTARY" must not truncate to "02/25 · …".
          Text(trackLabel)
            .fixedSize()
            .accessibilityLabel(trackAccessibilityLabel)

          Button { step(1) } label: {
            Image(systemName: "chevron.right")
              .font(.system(size: 12, weight: .bold))
              .frame(width: 36, height: 30)
          }
          .accessibilityLabel("Next track")
        }
      }

      Text("-" + player.formatTimestamp(remaining ?? 0))
        .frame(maxWidth: .infinity, alignment: .trailing)
    }
    .font(.mono(12))
    .foregroundColor(.white.opacity(0.85))
    .padding(.horizontal, 5)
  }

  /// The mix entry that is playing, matched by audio URL like TracksView.
  private var currentEntryIndex: Int? {
    guard let url = (player.currentItem?.asset as? AVURLAsset)?.url else { return nil }
    return mix.firstIndex { $0.track.audio?.url == url }
  }

  /// "03/09" for a master; "03/09 · DEMO" for any other kind, so a memo or
  /// commentary does not pass for the song.
  private var trackLabel: String {
    guard let index = currentEntryIndex else { return "--/\(String(format: "%02d", mix.count))" }
    let entry = mix[index]
    let position = String(format: "%02d/%02d", entry.number, mix.count)
    return entry.track.type == .master ? position : "\(position) · \(entry.track.type.label)"
  }

  private var trackAccessibilityLabel: String {
    guard let index = currentEntryIndex else { return "Track" }
    let entry = mix[index]
    return "Track \(entry.number) of \(mix.count), \(entry.track.type.label.lowercased())"
  }

  /// Plays the previous or next entry in the mix, the same order as Tracks.
  private func step(_ offset: Int) {
    let target = (currentEntryIndex ?? -1) + offset
    guard mix.indices.contains(target), let url = mix[target].track.audio?.url else { return }
    Haptics.shared.tick()
    player.playItem(with: url)
  }

  /// The tape counter while scrubbing by title or by reel.
  @ViewBuilder
  private var scrubReadout: some View {
    if let scrubSeconds, let durationSeconds {
      Text("\(player.formatTimestamp(scrubSeconds)) / \(player.formatTimestamp(durationSeconds))")
        .font(.mono(20, weight: .medium))
        .foregroundColor(.black)
        .padding(.horizontal, 14)
        .padding(.vertical, 6)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.mxAccent))
        .offset(y: -50)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
  }

  public static func == (lhs: Listen, rhs: Listen) -> Bool {
    return lhs.artist == rhs.artist && lhs.song == rhs.song
  }
}

extension Listen: HasRootNavigationController {}

#Preview {
  Listen(
    artist: Artist.fixture(),
    song: Song.fixture(title: "Wherever you are")
  )
}
