import Models
import XCTest

/// The Tracks sheet's one numbered mix: free tracks and owned extras merged
/// in the artist's order, each shown once, with ownership marked.
final class MixTests: XCTestCase {
  func testMergesBothListsInSortOrderAndNumbersFromOne() {
    let master = track(.master, sortOrder: 0)
    let memo = track(.voiceMemo, sortOrder: 2)
    let extra = track(.demo, sortOrder: 1, tier: .paid)

    let mix = Mix.entries(tracks: [master, memo], premiumTracks: [extra])

    XCTAssertEqual(mix.map(\.track.id), [master.id, extra.id, memo.id])
    XCTAssertEqual(mix.map(\.number), [1, 2, 3])
  }

  func testTrackInBothListsShowsOnce() {
    // A paid track bought by itself comes back from both `tracks` and
    // `premiumTracks`.
    let bought = track(.master, sortOrder: 1, tier: .paid, userHasEntitlement: true)

    let mix = Mix.entries(tracks: [bought], premiumTracks: [bought])

    XCTAssertEqual(mix.count, 1)
    XCTAssertTrue(mix[0].isOwned)
  }

  func testPremiumTrackIsOwnedWhenTheSongWasBought() {
    // A song purchase grants no per-track entitlement, so the track reports
    // `userHasEntitlement == false`. Its place in `premiumTracks` is the proof.
    let extra = track(.commentary, sortOrder: 0, tier: .paid, userHasEntitlement: false)

    let mix = Mix.entries(tracks: [], premiumTracks: [extra])

    XCTAssertTrue(mix[0].isOwned)
  }

  func testFreeTrackIsNeverOwned() {
    let free = track(.master, sortOrder: 0)

    XCTAssertFalse(Mix.entries(tracks: [free], premiumTracks: [])[0].isOwned)
  }

  func testTiesKeepArrivalOrder() {
    // Most tracks have no sortOrder set, so they tie.
    let first = track(.master, sortOrder: 0)
    let second = track(.demo, sortOrder: 0)
    let third = track(.voiceMemo, sortOrder: 0, tier: .paid)

    let mix = Mix.entries(tracks: [first, second], premiumTracks: [third])

    XCTAssertEqual(mix.map(\.track.id), [first.id, second.id, third.id])
  }

  func testTrackWithoutAudioIsLeftOut() {
    let silent = track(.demo, sortOrder: 0, hasAudio: false)

    XCTAssertTrue(Mix.entries(tracks: [silent], premiumTracks: []).isEmpty)
  }

  func testDurationSumsTheMix() {
    let mix = Mix.entries(
      tracks: [track(.master, sortOrder: 0), track(.demo, sortOrder: 1)],
      premiumTracks: []
    )

    XCTAssertEqual(Mix.duration(of: mix), 2 * MXAudio.fixture().duration)
  }

  func testKindLabels() {
    XCTAssertEqual(Track.TrackType.master.label, "MASTER")
    XCTAssertEqual(Track.TrackType.demo.label, "DEMO")
    XCTAssertEqual(Track.TrackType.voiceMemo.label, "VOICE MEMO")
    XCTAssertEqual(Track.TrackType.commentary.label, "COMMENTARY")
  }

  private func track(
    _ type: Track.TrackType,
    sortOrder: Int,
    tier: OfferTier = .free,
    userHasEntitlement: Bool? = nil,
    hasAudio: Bool = true
  ) -> Track {
    Track(
      id: UUID(),
      createdAt: Date(),
      updatedAt: Date(),
      title: "",
      caption: "",
      type: type,
      sortOrder: sortOrder,
      coverImage: nil,
      audio: hasAudio ? .fixture() : nil,
      price: tier == .free ? nil : 1.99,
      tier: tier,
      requiresEntitlement: tier != .free,
      userHasEntitlement: userHasEntitlement
    )
  }
}
