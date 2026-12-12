# Guide for AI coding assistants: the iPhone app

Read the root [`AGENTS.md`](../AGENTS.md) first. This file adds the facts that apply only to `ios/`.

`ios/` holds the iPhone app, its Share Extension, and its App Clip. The code is Swift, with SwiftUI and some UIKit. The app gets all of its data and rules from the GraphQL API in `server/`.

## Tools

- Xcode. This snapshot was built with Xcode 27.2 and an iOS 26.5 Simulator.
- XcodeGen: `brew install xcodegen`. This snapshot was built with XcodeGen 2.46.0.
- A Simulator build needs no Apple developer account.

## Project layout

| Path | What it contains |
|---|---|
| `project.yml` | The XcodeGen definition of each target, scheme, setting, package, `Info.plist` key, and entitlement. |
| `iOS/` | The app target: `AppDelegate`, `SceneDelegate`, and the screens in `iOS/Views/`. |
| `ShareExtension/` | The Share Extension. It adds images, video, and audio from other apps. |
| `SongPreviewClip/` | The App Clip. It opens a song preview from a link. |
| `Packages/mx/` | The local Swift package `MX`. It holds most of the code, in 25 modules. [`DOCUMENTATION.md`](DOCUMENTATION.md) lists them. |
| `Packages/mx/Tests/AppCoreTests/` | The package tests. |
| `Tests/` | Shared stubs for the `iOSTests` target. It is not a test target of its own. |
| `Configuration/` | The xcconfig files for the `Local`, `Dev`, and `Prod` configurations. |
| `scripts/swift-graphql-codegen.sh` | Makes the GraphQL client code again from the API schema. |
| `ci_scripts/` | Optional Xcode Cloud scripts. See "Xcode Cloud". |

## Generate the project

`mx.xcodeproj` and the three `Info.plist` files are generated. Git ignores them. Do not edit them. Change `project.yml` instead.

1. Close Xcode.
2. Run `xcodegen` in `ios/`.
3. Open `mx.xcodeproj`.

Run `xcodegen` again after you add a file, remove a file, or change `project.yml`. If Xcode shows project errors that you cannot explain, delete `mx.xcodeproj` and run `xcodegen` again.

## Schemes and configurations

`project.yml` makes six shared schemes: `iOS Local`, `iOS Dev`, `iOS Prod`, `SongPreviewClip Local`, `SongPreviewClip Dev`, and `SongPreviewClip Prod`. The `iOS` schemes also build the Share Extension and the App Clip, because the app embeds them.

`Local`, `Dev`, and `Prod` are not configuration names. The configurations are `Local Debug`, `Local Release`, `Dev Debug`, `Dev Release`, `Prod Debug`, and `Prod Release`. Each scheme selects the correct configuration.

**CAUTION:** Do not pass `-configuration Release` to `xcodebuild`. No configuration has that name, so the build uses the wrong settings.

| Configuration | Server | Where the values come from |
|---|---|---|
| Local | The API, sign-in, and media on this Mac (`localhost`) | `Configuration/Local.xcconfig` |
| Dev, Prod | A server that you deploy | They are empty in `Dev.xcconfig` and `Prod.xcconfig`. Set them in `Configuration/Secrets.xcconfig`. |

`Configuration/Secrets.xcconfig` overrides each other value. Copy it from `Secrets.example.xcconfig`. Git ignores it. Put real keys in this file only.

## Build and test

Find the Simulators that your Xcode has:

```bash
xcodebuild -scheme 'iOS Local' -showdestinations
```

Build the app. Use a Simulator name from the list:

```bash
xcodebuild -scheme 'iOS Local' -destination 'platform=iOS Simulator,name=iPhone 17 Pro' build
```

Run the app in a Simulator without Xcode's window. MX must run first (`yarn start` in `server/`). Run these commands in `ios/`:

```bash
xcodegen
xcodebuild -scheme 'iOS Local' -destination 'platform=iOS Simulator,name=iPhone 17 Pro' -derivedDataPath build build
xcrun simctl boot 'iPhone 17 Pro'
open -a Simulator || open -a DeviceHub
xcrun simctl install booted 'build/Build/Products/Local Debug-iphonesimulator/iOS.app'
xcrun simctl launch booted app.majr.mx
```

`simctl boot` fails with "Unable to boot device in current state: Booted" when the Simulator already runs. That is correct. Xcode 27 has no Simulator app. It shows Simulators in the DeviceHub app, so `open -a Simulator` fails and `open -a DeviceHub` runs. The `build` folder uses about 10 GB. Git ignores it. Delete it when you no longer need it. Then tell the person to sign in with `2015550123` and the code `123456`, and to tap **Skip** on the profile screen. Local sign-in sends one code each 60 seconds for a phone number, so after a web sign-in, wait one minute. The feed shows the demo posts.

Run the package tests in `Packages/mx`. They do not build the app, so they are fast:

```bash
xcodebuild test -scheme MX-Package -destination 'platform=iOS Simulator,name=iPhone 17 Pro' -only-testing:AppCoreTests
```

Run the app tests in `ios/`. This command builds the app first, so it takes minutes:

```bash
xcodebuild test -scheme 'iOS Local' -destination 'platform=iOS Simulator,name=iPhone 17 Pro' -only-testing:iOSTests
```

- Put tests for package code in `Packages/mx/Tests/`. Put tests for code in `iOS/` next to that code, in a file named `*Tests.swift`. The app targets do not compile these files. The `iOSTests` target compiles them.
- In a test, make `AppDataManager` with `autoRefresh: false`. If you do not, its first load runs at the same time as the test.
- In a test, load with `refresh(force: true)`. The unforced path reads the shared sign-in state, `AuthClient.shared`, and a test bundle has no sign-in configuration.
- Model fixtures, such as `Artist.fixture()` and `Song.fixture()`, are in `Packages/mx/Sources/Models`.
- A test cannot check views and gestures. For a UI change, run the app in the Simulator and look at the change.

## Optional services

Each optional service is off when its key is empty. The keys are empty in each configuration until you set them in `Secrets.xcconfig`. Keep this rule: read each key through `Configuration` (`Packages/mx/Sources/Configuration/Configuration.swift`), and do not start a service without its key.

| Service | Keys | Code |
|---|---|---|
| Error reports (Sentry) | `SENTRY_DSN` | `iOS/AppDelegate.swift`, `ShareExtension/Views/RootView.swift` |
| Analytics (PostHog) | `POSTHOG_PROJECT_TOKEN` | `Packages/mx/Sources/Analytics` |
| Install attribution (Singular) | `SINGULAR_SDK_KEY`, `SINGULAR_SDK_SECRET` | `iOS/Views/AuthorizationRequestView.swift` |
| In-app feed (Knock) | `KNOCK_PUBLISHABLE_KEY`, `KNOCK_FEED_ID`, `KNOCK_FEED_USER_ID` | `Packages/mx/Sources/KnockClient` |
| Apple Pay through Stripe | `STRIPE_PUBLISHABLE_KEY` | `Packages/mx/Sources/Purchasing/PaymentHandler.swift` |

Only the `Analytics` module imports the PostHog SDK. To report an event, add a case to `Analytics.Event`, and call `Analytics.capture(_:_:)`. To check a new event, set `POSTHOG_PROJECT_TOKEN` in `Secrets.xcconfig`.

## Stable identifiers

A public fork is a new app. Before its first release, it must change the identifiers in this table, one time. The [rebrand skill](../.claude/skills/rebrand/SKILL.md) changes them, and [`TRADEMARKS.md`](../TRADEMARKS.md) requires the change. After the first release, do not change them again, because each change breaks something for current users.

| Identifier | Value in this snapshot | What breaks if you change it after a release |
|---|---|---|
| Bundle identifier | `app.majr.mx`, and `app.majr.mx.<target>` for the extensions | It becomes a different app. Installed copies do not update. |
| App group | `group.app.majr.mx` | The app and its extensions stop sharing data. |
| Keychain access group | `$(AppIdentifierPrefix)app.majr.SharedItems` | All users are signed out. |
| Apple Pay merchant ID | `merchant.app.majr.mx` | Apple Pay stops until you register and set up the new ID. |
| In-app purchase product IDs | `app.majr.songstory_699`, `app.majr.btsalbum_1299` | Users lose access to content that they bought. The server prices also read these IDs. |

Some identifiers stay the same in a fork, because people do not see them. Examples are `ProductInfo.internalProductID` (the sign-in `product_access` key), the Core Data model name `majr`, the package path `Packages/mx`, and the Swift module `MX`. Step 6 of the rebrand skill lists them.

Read the product name from `ProductInfo.displayName`. Do not write the name into a new screen.

The hub image is the same artwork as the app icon. It is in `Packages/mx/Sources/Helpers/Resources/Brand.xcassets/Hub.imageset/` and in the launch screen images, `iOS/Assets.xcassets/LaunchHubs.imageset/`. When you replace the app icon, replace these images too.

## GraphQL client code

[swift-graphql](https://github.com/maticzav/swift-graphql) generates `Packages/mx/Sources/GraphQLClient/GraphQL/API.swift`. Do not edit this file. People wrote the queries and mutations in `GraphQL/Queries/` and `GraphQL/Mutations/`.

After a change to the API schema, make `API.swift` again:

1. Install the generator: `brew install maticzav/swift-graphql/swiftgraphql`. This snapshot used version 5.1.2.
2. Start the API. Follow "Get started" in the root [`README.md`](../README.md).
3. In `ios/`, run `sh scripts/swift-graphql-codegen.sh`.
4. Build the app, and fix each caller that the change breaks.

A different version of the generator can change the order of the arguments in `API.swift`, and then the callers break. For this reason, builds do not run the script.

## Xcode Cloud

`ci_scripts/` holds the scripts that the closed service ran in Xcode Cloud. Local builds do not use them.

- `ci_post_clone.sh` installs XcodeGen 2.38.0 and runs it.
- `ci_post_xcodebuild.sh` sends the debug symbols of each archive to Sentry. It stops the archive if `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, or `SENTRY_PROJECT` is not set. If you do not use Sentry, delete this script.

No GitHub workflow builds or tests the app. You can add one. [`DECISIONS.md`](../DECISIONS.md) gives the old reason.

## Code style

- `.swiftformat` holds the format settings, with two spaces for each indent level. No tool runs SwiftFormat automatically.
- Prefer value types and `async`/`await`. Do not force-unwrap a value that can be missing.
- Do UI updates on `@MainActor`. Cancel long tasks when they are not necessary, as the Search code does.
- Name types and files after the feature, for example `ArtistViewModel`.
- Do not add `print` calls. The code has many old `print` calls. Remove them when you change the code near them.
