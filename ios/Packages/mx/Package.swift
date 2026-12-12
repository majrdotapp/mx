// swift-tools-version: 5.9
// The swift-tools-version declares the minimum version of Swift required to build this package.

import PackageDescription

// Release optimization is on for every target except one.
//
// An earlier version applied `.unsafeFlags(["-Onone"], .when(configuration: .release))`
// to all 25 targets — the whole 23,658 lines of shared code shipped
// unoptimized to work around a Swift compiler bug.
//
// An `iOS Prod` archive at `-O` on Xcode 26.5 compiles 24 of the 25 clean.
// Only `MediaPlayers` fails, so only `MediaPlayers` keeps the workaround, via
// `unoptimizedSwiftSettings` below. AppCore, GraphQLClient, Models, Listen,
// Discover, Search and the rest are optimized again.
private let releaseSwiftSettings: [SwiftSetting] = []

// The one exception. `MediaPlayers` (the AVPlayer wrappers, AudioManager,
// MainAudioPlayer, VideoPlayer) does not survive Release optimization — the
// whole-module compile of its nine files fails during archive.
//
// `unsafeFlags` is the cost of this line: SwiftPM refuses to resolve a package
// that declares them as a dependency of another package. Irrelevant today —
// the app depends on MX by local path — but it is why narrowing further is
// worth doing.
//
// To narrow it to the function rather than the module: archive with this
// removed, read the diagnostic, and put `@_optimize(none)` on the single
// offending declaration instead. Then delete this array.
private let unoptimizedSwiftSettings: [SwiftSetting] = [
  .unsafeFlags(["-Onone"], .when(configuration: .release))
]

let package = Package(
  name: "MX",
  platforms: [
    .iOS(.v16),
  ],
  products: [
    // Products define the executables and libraries a package produces, making them visible to other packages.
    .library(name: "AdaptiveSheet", targets: ["AdaptiveSheet"]),
    .library(name: "Analytics", targets: ["Analytics"]),
    .library(name: "Auth", targets: ["Auth"]),
    .library(name: "AppCore", targets: ["AppCore"]),
    .library(name: "Carousel", targets: ["Carousel"]),
    .library(name: "Configuration", targets: ["Configuration"]),
    .library(name: "Dial", targets: ["Dial"]),
    .library(name: "Discover", targets: ["Discover"]),
    .library(
      name: "FullScreenSwipeNavigationController",
      targets: ["FullScreenSwipeNavigationController"]
    ),
    .library(name: "Gallery", targets: ["Gallery"]),
    .library(name: "GraphQLClient", targets: ["GraphQLClient"]),
    .library(name: "Haptics", targets: ["Haptics"]),
    .library(name: "Helpers", targets: ["Helpers"]),
    .library(name: "KnockClient", targets: ["KnockClient"]),
    .library(name: "Listen", targets: ["Listen"]),
    .library(name: "Lyrics", targets: ["Lyrics"]),
    .library(name: "MediaPlayers", targets: ["MediaPlayers"]),
    .library(name: "Models", targets: ["Models"]),
    .library(name: "Navigation", targets: ["Navigation"]),
    .library(name: "Purchasing", targets: ["Purchasing"]),
    .library(name: "Persistence", targets: ["Persistence"]),
    .library(name: "Routing", targets: ["Routing"]),
    .library(name: "Search", targets: ["Search"]),
    .library(name: "ShareSheetView", targets: ["ShareSheetView"]),
    .library(name: "IdentityAuth", targets: ["IdentityAuth"]),
  ],
  dependencies: [
    // `.git` suffix matches Package.resolved's `location` exactly. Dependabot's Swift
    // updater matches manifest URLs to resolved pins by string, so a bare-vs-`.git`
    // mismatch makes it skip the package entirely (dependabot-core#10296, still open).
    // This was the only such mismatch of the 11 direct dependencies.
    .package(url: "https://github.com/nicklockwood/LRUCache.git", from: "1.0.0"),
    .package(url: "https://github.com/onevcat/Kingfisher", from: "8.12.0"),
    .package(url: "https://github.com/PostHog/posthog-ios", from: "3.69.12"),
    .package(url: "https://github.com/getsentry/sentry-cocoa", from: "9.26.0"),
    .package(url: "https://github.com/maticzav/swift-graphql", from: "5.1.2"),
    .package(url: "https://github.com/pointfreeco/swift-url-routing", from: "0.6.2"),
    .package(url: "https://github.com/sunshinejr/SwiftyUserDefaults", from: "5.3.0"),
    .package(url: "https://github.com/kishikawakatsumi/KeychainAccess", from: "4.2.2"),
    .package(url: "https://github.com/pointfreeco/swift-composable-architecture", from: "1.26.1"),
    .package(url: "https://github.com/knocklabs/knock-swift.git", from: "1.2.9"),
    // StripeApplePay only — the Swift-only module that provides STPApplePayContext
    // without PaymentSheet. Tracks/posts have artist-set prices that StoreKit tiers
    // can't express, so they charge through Stripe via Apple Pay.
    .package(url: "https://github.com/stripe/stripe-ios", from: "26.0.0"),
  ],
  targets: [
    // Targets are the basic building blocks of a package, defining a module or a test suite.
    // Targets can depend on other targets in this package and products from dependencies.
    .target(name: "AdaptiveSheet", swiftSettings: releaseSwiftSettings),
    // The only target that sees the analytics SDK. Everything that reports an
    // event depends on this, never on PostHog directly.
    .target(
      name: "Analytics",
      dependencies: [
        .product(name: "PostHog", package: "posthog-ios"),
        "Configuration",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Auth",
      dependencies: [
        "IdentityAuth",
        "Configuration",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "AppCore",
      dependencies: [
        .product(name: "Kingfisher", package: "Kingfisher"),
        .product(name: "Sentry", package: "sentry-cocoa"),
        .product(name: "LRUCache", package: "LRUCache"),
        "Auth",
        "Configuration",
        "MediaPlayers",
        "Models",
        "Navigation",
        "GraphQLClient",
        "SwiftyUserDefaults",
        "IdentityAuth",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(name: "Carousel", swiftSettings: releaseSwiftSettings),
    .target(name: "Configuration", swiftSettings: releaseSwiftSettings),
    .target(
      name: "Dial",
      dependencies: [
        "Analytics",
        "AppCore",
        "MediaPlayers",
        "GraphQLClient",
        "Carousel",
        "Haptics",
        "Helpers",
        "Kingfisher",
        "Models",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    // The Discover feed's model: random posts from every artist, paged and
    // prefetched. The cells that draw it live in the app.
    .target(
      name: "Discover",
      dependencies: [
        .product(name: "Kingfisher", package: "Kingfisher"),
        "AppCore",
        "GraphQLClient",
        "Models",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "FullScreenSwipeNavigationController",
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Gallery",
      dependencies: [
        "AppCore",
        "MediaPlayers",
        "Models",
        "GraphQLClient",
        "Haptics",
        "Kingfisher",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "GraphQLClient",
      dependencies: [
        .product(name: "Sentry", package: "sentry-cocoa"),
        .product(name: "GraphQL", package: "swift-graphql"),
        .product(name: "SwiftGraphQL", package: "swift-graphql"),
        .product(name: "SwiftGraphQLClient", package: "swift-graphql"),
        "Auth",
        "Configuration",
        "Helpers",
        "Models",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Helpers",
      dependencies: ["Configuration"],
      // Brand assets: Geist Mono (OFL, license beside it) and the hub artwork.
      resources: [.process("Resources")],
      swiftSettings: releaseSwiftSettings
    ),
    .target(name: "Haptics", swiftSettings: releaseSwiftSettings),
    .target(
      name: "MediaPlayers",
      dependencies: [
        .product(name: "Kingfisher", package: "Kingfisher"),
        "Models",
        "Helpers",
      ],
      // The only target that does not build at -O. See the note at the top.
      swiftSettings: unoptimizedSwiftSettings
    ),
    .target(
      name: "Models",
      dependencies: [
        "Helpers",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "KnockClient",
      dependencies: [
        .product(name: "Knock", package: "knock-swift"),
        "Auth",
        "Configuration",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Listen",
      dependencies: [
        .product(name: "Kingfisher", package: "Kingfisher"),
        // Declared, not inherited. Listen reports events of its own and used to
        // reach Mixpanel through Dial/Purchasing, which compiled only for as
        // long as those kept the dependency.
        "Analytics",
        "AdaptiveSheet",
        "AppCore",
        "Dial",
        "Haptics",
        "Helpers",
        "Gallery",
        "GraphQLClient",
        "Lyrics",
        "Purchasing",
        "Models",
        "ShareSheetView",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Lyrics",
      dependencies: [
        "AdaptiveSheet",
        "GraphQLClient",
        "Helpers",
        "MediaPlayers",
        "Models",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Navigation",
      dependencies: [
        "FullScreenSwipeNavigationController",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Persistence",
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Purchasing",
      dependencies: [
        .product(name: "StripeApplePay", package: "stripe-ios"),
        .product(name: "Sentry", package: "sentry-cocoa"),
        "Analytics",
        "GraphQLClient",
        "Configuration",
        "Models",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Routing",
      dependencies: [
        .product(name: "URLRouting", package: "swift-url-routing"),
        "AppCore",
        "FullScreenSwipeNavigationController",
        "Gallery",
        "Listen",
        "Models",
        "Navigation",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "Search",
      dependencies: [
        "AppCore",
        "GraphQLClient",
        "Helpers",
      ],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "ShareSheetView",
      dependencies: [],
      swiftSettings: releaseSwiftSettings
    ),
    .target(
      name: "IdentityAuth",
      dependencies: ["KeychainAccess"],
      swiftSettings: releaseSwiftSettings
    ),
    .testTarget(
      name: "AppCoreTests",
      dependencies: [
        "AppCore",
        "Discover",
        "GraphQLClient",
        "Helpers",
        "IdentityAuth",
        "MediaPlayers",
        "Models",
        "Purchasing",
        // SellContractTests encode mutations the way the client sends them.
        .product(name: "GraphQL", package: "swift-graphql"),
        .product(name: "SwiftGraphQL", package: "swift-graphql"),
      ]
    ),
  ]
)
