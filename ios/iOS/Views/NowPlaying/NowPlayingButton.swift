import AppCore
import Helpers
import MediaPlayers
import Models
import SwiftUI

struct NowPlayingButton: View {
  // The button's slot, where SceneDelegate pins it: the trailing end of the
  // header row — Discover's 50pt menu-and-search row, and the nav bar row on
  // pushed screens. Offsets are from the safe area. 28pt icon + 8pt padding
  // per side: the frame bounds the glass circle and the tap target.
  static let size: CGFloat = 44
  /// Centers the button in Discover's 50pt header row.
  static let top: CGFloat = 3
  /// Matches Discover's header inset, so the button ends where the row does.
  static let trailing: CGFloat = 20

  @ObservedObject var audioManager = AudioManager.shared

  var onTap: @MainActor (Artist, Song) -> Void

  private var isWaiting: Bool { audioManager.isMainAudioWaiting }

  private var isShown: Bool { audioManager.isNowPlayingShown }

  var body: some View {
    Button(action: {
      if let artist = audioManager.mainAudioPlayer?.artist,
         let song = audioManager.mainAudioPlayer?.song
      {
        onTap(artist, song)
      }
    }) {
      // Hidden by opacity and Glass.identity, not a branch: a branch would
      // rebuild the hubs and restart their turn on every show.
      icon
        .opacity(isShown ? 1 : 0)
        .glassIconBackground(isActive: isShown)
    }
    .disabled(!isShown)
    .animation(.easeInOut(duration: 0.25), value: isShown)
    .accessibilityLabel(isWaiting ? "Now playing, loading" : "Now playing")
  }

  /// The two hubs of the tape that is playing. They wind fast while audio
  /// loads and turn at the Splash's speeds while it plays.
  private var icon: some View {
    HStack(spacing: 2) {
      HubView(period: isShown ? (isWaiting ? Tape.windPeriod : 3.6) : nil)
      HubView(period: isShown ? (isWaiting ? Tape.windPeriod : 2.6) : nil)
    }
    .frame(width: 34, height: 16)
    .frame(width: 28, height: 28)
    .padding(8)
  }
}

// Keeps the trailing end of a header row clear of the floating button while
// it shows. Its own view, so only this modifier — not the whole screen it
// sits in — re-renders when playback starts or stops.
private struct NowPlayingClearance: ViewModifier {
  @ObservedObject var audioManager = AudioManager.shared

  func body(content: Content) -> some View {
    content
      .padding(.trailing, audioManager.isNowPlayingShown ? NowPlayingButton.size + 10 : 0)
      .animation(.easeInOut(duration: 0.25), value: audioManager.isNowPlayingShown)
  }
}

private extension AudioManager {
  /// Shown while the main player plays or buffers, except on that song's own
  /// Listen screen, where the cassette face already shows the same state.
  /// The button and the clearance read this one value, so the reserved slot
  /// is there exactly while the button is.
  var isNowPlayingShown: Bool {
    let isActive = isMainAudioPlaying || isMainAudioWaiting
    let isOnItsListen = foregroundSongID != nil
      && foregroundSongID == mainAudioPlayer?.song.id
    return isActive && !isOnItsListen
  }
}

extension View {
  /// Reserves the now-playing slot at the trailing end of a header row.
  /// Apply inside the row's horizontal inset.
  func nowPlayingClearance() -> some View {
    modifier(NowPlayingClearance())
  }
}

struct NowPlayingButton_Previews: PreviewProvider {
  static var previews: some View {
    NowPlayingButton(onTap: { print($0, $1) })
  }
}
