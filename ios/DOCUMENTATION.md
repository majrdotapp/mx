# MX iPhone app: how the code is organized

This file describes the targets, the modules, and the main types of the iPhone app. For the build commands, the schemes, and the rules for a change, read [`AGENTS.md`](AGENTS.md).

## Targets

| Target | Folder | What it does |
|---|---|---|
| `iOS` | `iOS/` | The app. Fans swipe a feed of posts, open songs, listen, follow artists, and buy extras. |
| `ShareExtension` | `ShareExtension/` | Adds images, video, and audio from other apps to an artist's project. |
| `SongPreviewClip` | `SongPreviewClip/` | The App Clip. It opens a song from a link and offers the full app. |
| `iOSTests` | `iOS/**/*Tests.swift`, `Tests/` | The app tests. |

All three app targets use the local Swift package `MX` in `Packages/mx`. `project.yml` lists the modules that each target uses.

## Modules in `Packages/mx/Sources`

| Module | What it contains |
|---|---|
| `AppCore` | `AppDataManager` (the shared app state), `VideoPlayerCache`, `ImageCacheConfiguration`, and the shared user defaults. |
| `Discover` | `DiscoverFeedViewModel`, the model of the Discover feed. The cells that draw it are in `iOS/Views/Discover/`. |
| `Listen` | `Listen`, the song screen, and `PurchaseButton`. |
| `Dial` | `DialView`, a knob that the fan turns to move through the dated photos of a song. |
| `Gallery` | `GalleryView`, the full-screen view of the photos and videos of a post. |
| `Lyrics` | `LyricsView` and the lyric commentary player. |
| `MediaPlayers` | `AudioPlayer`, `MainAudioPlayer`, `AudioManager`, and `VideoPlayer`. |
| `Search` | `SearchView` and `SearchBar`. |
| `Routing` | `Routing`, which opens a screen from a web link or a notification. |
| `Purchasing` | `Store` (App Store purchases of songs) and `PaymentHandler` (Apple Pay through Stripe, for tracks and posts). |
| `GraphQLClient` | The GraphQL client, the generated `API.swift`, the queries and mutations, and one service and one repository protocol for each area. |
| `Models` | The data types, such as `Artist`, `Song`, `Post`, and `Track`, and their test fixtures. |
| `IdentityAuth` | `AuthClient`, the phone sign-in client for Supabase Auth, and `KeychainStorage`, which keeps the session. |
| `Auth` | `AuthClient.shared`, the one sign-in client that the app uses. |
| `Configuration` | `Configuration`, which reads the xcconfig values from `Info.plist`, and `ProductInfo`, which holds the product name. |
| `Analytics` | The only module that imports the PostHog SDK. |
| `KnockClient` | The What's New feed (Knock). |
| `Persistence` | Core Data. It records when the fan last opened the What's New feed of each artist. |
| `Helpers` | Extensions, the Geist Mono font, and the hub artwork. |
| `Navigation`, `FullScreenSwipeNavigationController` | The navigation controller with a full-screen swipe back. |
| `AdaptiveSheet`, `Carousel`, `Haptics`, `ShareSheetView` | Small UI parts. |

## App start

1. `AppDelegate` registers the font, sets the image cache limits, and starts the audio session. Then it starts Sentry and `Analytics`. Each one does nothing when its key is empty.
2. `AppDelegate` connects the sign-in state to the per-user state. A sign-in identifies the user in analytics. A sign-out clears the user data.
3. `SceneDelegate` makes the window and opens universal links through `Routing`.
4. `RootView` shows these screens in order: `VersionCheck`, `AuthWrapperView` (sign-in), `AuthorizationRequestView` (notification and tracking questions), `Education`, `LoadingView`, and then `DiscoverView`.

## App state: `AppDataManager`

`AppDataManager.shared` holds the artists, the selected artist, and the selected song. It is `@MainActor`.

| Member | What it does |
|---|---|
| `refresh(force:)` | Loads the artists from the API. Without `force`, it loads only when it must. |
| `select(artist:)` | Selects an artist by identity. Prefer it to `selectArtist(index:)`. A refresh replaces `artists`, so an index from before a refresh can name a different artist. |
| `selectArtist(index:)` | Selects by position. It returns `nil` when the index is out of range. |
| `toggleFollow(artist:)`, `toggleFollow(song:)`, `isFollowing(artist:)`, `isFollowing(song:)` | Follow and unfollow. |

## Sign-in

`IdentityAuth.AuthClient` sends a code to a phone number and verifies it against Supabase Auth (`IDENTITY_URL`). `AuthURLProtocol` adds the session token to each API request, and it refreshes the token when it expires. `AuthClient.state` is `.loading`, `.authenticated(Session)`, `.nosession`, or `.error(String)`.

When `IDENTITY_URL` is empty or is not an `http` or `https` address, `AuthClient.isConfigured` is `false`, and the client refuses each sign-in request. `AppDelegate` then reports the error to Sentry, if Sentry is on.

## Links

`Routing.shared.handleDeepLink(url:animated:refresh:deferWhenNotLoaded:)` opens a screen from a link. The routes are in `Routing.appRouter`:

| Link path | Screen |
|---|---|
| `/` | The feed |
| `/<artist>` | The artist |
| `/<artist>/<song>` | The song |
| `/<artist>/<song>/posts/<id>` | A post of the song |
| `/<artist>/<song>/tracks/<id>` | A track of the song |

The links use the domain `getmx.app`, which belonged to the closed service. [`API.md`](../API.md) lists the links, and the rebrand skill changes the domain.

## Purchases

- A song is an App Store in-app purchase. `Store.purchase(_:)` buys it with StoreKit, and the server checks the transaction. The local StoreKit test file is `iOS/majr.storekit`.
- A track or a post has a price that the artist sets. `PaymentHandler` charges it with Apple Pay through Stripe. The server gives the access only after Stripe confirms the payment.

The app does no access check of its own. It shows what the API returns.

## Configuration

`Configuration` reads each value from `Info.plist`. `project.yml` copies each value there from the xcconfig files. A missing value does not stop the build. An empty value turns an optional service off. For the values, read "Schemes and configurations" and "Optional services" in [`AGENTS.md`](AGENTS.md).

## Main dependencies

The Swift packages are in `project.yml` and `Packages/mx/Package.swift`. `Packages/mx/Package.resolved` pins each version.

| Package | Use |
|---|---|
| swift-graphql | The GraphQL client and the code generator |
| Kingfisher | Image loading and caching |
| KeychainAccess | Session storage |
| PhoneNumberKit | Phone number input |
| swift-url-routing | Link routes |
| stripe-ios (`StripeApplePay`) | Apple Pay for tracks and posts |
| sentry-cocoa | Error reports |
| posthog-ios | Analytics |
| Singular-iOS-SDK | Install attribution |
| knock-swift | The What's New feed |
