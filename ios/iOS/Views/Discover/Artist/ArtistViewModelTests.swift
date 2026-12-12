import XCTest

@testable import iOS

@MainActor
class ArtistViewModelTests: XCTestCase {
  func testTogglesSongSelector() {
    var generatesHaptic = false

    let vm = ArtistViewModel(
      haptics: HapticsStub(tick: { _, _ in
        generatesHaptic = true
      })
    )

    XCTAssertEqual(vm.isShowingSongSelector, false)
    vm.showSongSelector()
    XCTAssertEqual(generatesHaptic, true)
    XCTAssertEqual(vm.isShowingSongSelector, true)
    vm.hideSongSelector()
    XCTAssertEqual(vm.isShowingSongSelector, false)
  }

  // Two empty stubs stood here. The behaviour they described — a song choice
  // surviving a trip to another artist, and defaulting to the first song —
  // lives in AppDataManager, so it is now asserted for real in
  // AppCoreTests/AppDataManagerSelectionTests, where it can actually run.
}
