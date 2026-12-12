# MX for iPhone

This folder holds the MX iPhone app, its Share Extension, and its App Clip. Fans used the app to listen to songs, follow artists, and buy extras. The code is Swift, with SwiftUI and some UIKit.

![The feed, an artist page, the song player, and the Dial, with the demo data](../docs/images/iphone-app.webp)

The root [`README.md`](../README.md) tells you how to run all of MX on one Mac. This file adds the facts for the iPhone app only.

## What you need

- A Mac with Xcode. This snapshot was built with Xcode 27.2.
- XcodeGen: `brew install xcodegen`.
- The server, sign-in, and Docker services from "Get started" in the root `README.md`.

A Simulator build needs no Apple developer account.

## Run the app in the Simulator

1. Start MX. Follow "Get started" in the root `README.md`.
2. Close Xcode.
3. Run `xcodegen` in this folder. It makes `mx.xcodeproj` from `project.yml`.
4. Open `mx.xcodeproj` in Xcode.
5. Select the `iOS Local` scheme and an iPhone Simulator.
6. Select **Product > Run**.
7. Sign in with the phone number `2015550123` and the code `123456`.

The `iOS Local` scheme connects to the API on port 3001, to sign-in on port 54321, and to media on port 9000, all on this Mac. Step 9 in the root `README.md` shows the full steps in the app.

`mx.xcodeproj` and the `Info.plist` files are generated, and git ignores them. Change `project.yml`, and then run `xcodegen` again. If Xcode shows project errors that you cannot explain, delete `mx.xcodeproj` and run `xcodegen` again.

## Use your own server or keys

1. Copy `Configuration/Secrets.example.xcconfig` to `Configuration/Secrets.xcconfig`.
2. Set your values in `Secrets.xcconfig`. Git ignores this file.

The `Dev` and `Prod` configurations have no server addresses until you set them in this file. Each optional service (Sentry, PostHog, Singular, Knock, Stripe) is off while its key is empty.

## Run the app on an iPhone

A real iPhone needs more than the Simulator:

- A paid Apple Developer account. Set `DEVELOPMENT_TEAM` in `Secrets.xcconfig`.
- Your own bundle identifiers, app group, keychain group, and Apple Pay merchant ID. The app uses push notifications, Apple Pay, an app group, associated domains, an App Clip, and a Share Extension. Apple must allow each one for your identifiers.
- Server addresses that the iPhone can reach. `localhost` works only in the Simulator. Use the network address of your Mac, or a deployed server.
- File storage that the iPhone can reach. The local MinIO listens only on your Mac. Do this step only on a network that you trust: in `server/docker-compose.yml`, change `'127.0.0.1:9000:9000'` to `'9000:9000'`. Then run `yarn docker` in `server/`.

The [rebrand skill](../.claude/skills/rebrand/SKILL.md) changes the identifiers. Read [`TRADEMARKS.md`](../TRADEMARKS.md) before you publish a build.

## Tests

Run the package tests in `Packages/mx`:

```bash
xcodebuild test -scheme MX-Package -destination 'platform=iOS Simulator,name=iPhone 17 Pro' -only-testing:AppCoreTests
```

Run the app tests in this folder:

```bash
xcodebuild test -scheme 'iOS Local' -destination 'platform=iOS Simulator,name=iPhone 17 Pro' -only-testing:iOSTests
```

Change the Simulator name to one that your Xcode has. `xcodebuild -scheme 'iOS Local' -showdestinations` lists them.

## More information

- [`AGENTS.md`](AGENTS.md): the schemes, the configurations, the identifiers, the GraphQL code generator, and the rules for a change.
- [`DOCUMENTATION.md`](DOCUMENTATION.md): the modules and the main types.
