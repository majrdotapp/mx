import Analytics
import AppCore
import AVFoundation
import Helpers
import MediaPlayers
import Models
import SwiftUI

/// Everything the artist shared for one song, as one numbered mix: masters,
/// demos, voice memos, and commentary in the artist's order.
struct TracksView: View {
  @EnvironmentObject var player: MainAudioPlayer

  var artistName: String
  var songTitle: String
  var mix: [MixEntry]

  @State var currentItemURL: URL? = nil

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        Text(songTitle)
          .font(.system(size: 24, weight: .bold))
        Text(summary)
          .font(.mono(11))
          .kerning(0.9)
          .foregroundStyle(.secondary)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 20)
      .padding(.bottom, 14)

      Divider()

      LazyVStack(spacing: 0) {
        ForEach(mix) { entry in
          row(entry)
          Divider().opacity(0.5)
        }
      }
      .padding(.horizontal, 20)
    }
    .padding(.top, 20)
    .onChange(of: player.currentItem) { newValue in
      currentItemURL = (newValue?.asset as? AVURLAsset)?.url
    }.onAppear {
      currentItemURL = (player.currentItem?.asset as? AVURLAsset)?.url
    }
  }

  /// "9 TRACKS · 28:47 · ARTIST"
  private var summary: String {
    let count = mix.count == 1 ? "1 TRACK" : "\(mix.count) TRACKS"
    let length = player.formatTimestamp(Double(Mix.duration(of: mix)))
    return "\(count) · \(length) · \(artistName.uppercased())"
  }

  private func row(_ entry: MixEntry) -> some View {
    let track = entry.track
    let audioURL = track.audio?.url
    let isCurrentItem = audioURL != nil && currentItemURL == audioURL

    return Button(action: {
      guard let audioURL else { return }
      player.playItem(with: audioURL)

      Analytics.capture(
        .alternativeTrackSelected,
        [
          "track_title": track.title,
          "artist_name": artistName,
          "song_title": songTitle
        ]
      )
    }) {
      HStack(spacing: 12) {
        Group {
          if isCurrentItem {
            // The tape that is playing: the same two hubs as the Now
            // Playing chip, still while paused.
            HStack(spacing: 2) {
              HubView(period: player.isPlaying ? 3.6 : nil)
              HubView(period: player.isPlaying ? 2.6 : nil)
            }
            .colorMultiply(.accentColor)
            .frame(height: 14)
          } else {
            Text(String(format: "%02d", entry.number))
              .font(.mono(13))
              .foregroundStyle(.secondary)
          }
        }
        .frame(width: 34, alignment: .leading)

        VStack(alignment: .leading, spacing: 4) {
          Text(track.title)
            .font(.system(size: 15, weight: .semibold))
            .foregroundColor(isCurrentItem ? .accentColor : .primary)
            .lineLimit(1)
          Text(track.type.label)
            .font(.mono(10))
            .kerning(1)
            .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)

        if entry.isOwned {
          Text("OWNED")
            .font(.mono(10))
            .kerning(1)
            .foregroundColor(.accentColor)
        }

        Text(isCurrentItem
          ? player.formatTimestamp(player.timeRemaining)
          : player.formatTimestamp(track.audio.map { Double($0.duration) }))
          .font(.mono(13))
          .foregroundColor(isCurrentItem ? .accentColor : .secondary)
      }
      .frame(minHeight: 58)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .disabled(isCurrentItem)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(accessibilityLabel(entry, isCurrent: isCurrentItem))
  }

  private func accessibilityLabel(_ entry: MixEntry, isCurrent: Bool) -> String {
    var parts = ["\(entry.number)", entry.track.title, entry.track.type.label.lowercased()]
    if entry.isOwned { parts.append("owned") }
    if isCurrent { parts.append("now playing") }
    return parts.joined(separator: ", ")
  }
}
