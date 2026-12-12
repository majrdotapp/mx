import Foundation

/// One song's tracks as a single numbered mix: masters, demos, voice memos,
/// and commentary in the artist's order, each with a kind label.
public struct MixEntry: Identifiable, Hashable {
  /// 1-based position in the mix.
  public let number: Int
  public let track: Track
  /// A paid track the listener can play, by buying it or the song.
  public let isOwned: Bool

  public var id: UUID { track.id }
}

public enum Mix {
  /// Builds the mix from a song's two track lists.
  ///
  /// `tracks` holds the free tracks plus paid tracks bought one by one.
  /// `premiumTracks` holds every paid track the listener may play, also those
  /// unlocked by buying the song. The lists overlap, so each track shows once.
  /// Tracks without audio cannot play and are left out.
  public static func entries(tracks: [Track], premiumTracks: [Track]) -> [MixEntry] {
    let premiumIDs = Set(premiumTracks.map(\.id))
    var seen = Set<UUID>()
    let unique = (tracks + premiumTracks).filter { track in
      track.audio != nil && seen.insert(track.id).inserted
    }

    // The server sorts each list by sortOrder; merging two lists needs the
    // sort again. The arrival index breaks ties, so the order is stable.
    let ordered = unique.enumerated()
      .sorted { ($0.element.sortOrder, $0.offset) < ($1.element.sortOrder, $1.offset) }
      .map(\.element)

    return ordered.enumerated().map { index, track in
      MixEntry(
        number: index + 1,
        track: track,
        isOwned: track.tier != .free
          && (premiumIDs.contains(track.id) || track.userHasEntitlement == true)
      )
    }
  }

  /// Total running time of the mix, in seconds.
  public static func duration(of entries: [MixEntry]) -> Int {
    entries.reduce(0) { $0 + ($1.track.audio?.duration ?? 0) }
  }
}

public extension Track.TrackType {
  /// The mono label printed on the mix row.
  var label: String {
    switch self {
    case .master: return "MASTER"
    case .demo: return "DEMO"
    case .voiceMemo: return "VOICE MEMO"
    case .commentary: return "COMMENTARY"
    }
  }
}
