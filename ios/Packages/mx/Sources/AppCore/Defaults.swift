import Foundation
import SwiftyUserDefaults

public extension DefaultsKeys {
  var searchQueries: DefaultsKey<[String]> {
    .init("searchQueries", defaultValue: [])
  }

  var artistSongSelection: DefaultsKey<[String: String]> {
    .init("artistSongSelection", defaultValue: [:])
  }

  var lastSeenEducation: DefaultsKey<Date?> {
    .init("lastSeenEducation")
  }
}

// `let`: no module can reassign the store from any thread. The .standard
// fallback keeps a target missing the app-group entitlement running (with
// unshared defaults) instead of crashing at process launch.
public let Defaults = DefaultsAdapter<DefaultsKeys>(
  defaults: UserDefaults(suiteName: "group.app.majr.mx") ?? .standard,
  keyStore: .init()
)

public extension DefaultsAdapter {
  func migrateUserDefaultsToAppGroups() {
    // User Defaults - Old
    let userDefaults = UserDefaults.standard

    // App Groups Default - New
    let groupDefaults = UserDefaults(suiteName: "group.app.majr.mx")

    // Key to track if we migrated
    let didMigrateToAppGroups = "didMigrateToAppGroups"

    if let groupDefaults = groupDefaults {
      if !groupDefaults.bool(forKey: didMigrateToAppGroups) {
        for (key, value) in userDefaults.dictionaryRepresentation() {
          groupDefaults.set(value, forKey: key)
        }
        groupDefaults.set(true, forKey: didMigrateToAppGroups)
        // groupDefaults.synchronize()
        print("Successfully migrated defaults")
      } else {
        print("No need to migrate defaults")
      }
    } else {
      print("Unable to create NSUserDefaults with given app group")
    }
  }
}
