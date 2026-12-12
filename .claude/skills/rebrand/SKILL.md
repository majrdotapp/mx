---
name: rebrand
description: Give a fork of MX its own name, logo, app icon, web address, and bundle identifiers. Use when the person asks to rename MX, rebrand it, change the app name, logo, or icon, or make a fork ready for other people to see. TRADEMARKS.md requires this change for every public fork.
---

# Rebrand MX

A fork that other people can see needs its own name, logo, app icon, and bundle identifiers. [`TRADEMARKS.md`](../../../TRADEMARKS.md) gives the rules. This skill changes each of these items. It does not change the internal identifiers that people never see.

Explain the plan to the person before you change a file. Do the steps in order, and check the result at the end.

## 1. Ask for the new values

Ask the person for these values. Do not guess them.

| Value | Example | If the person does not have it |
|---|---|---|
| The new name | Tidepool | Required. Stop until you have it. |
| The owner name. It replaces "MAJR" in "MAJR Account" and in the fee text. | Tidepool Music | Use the new name. |
| The fan web address | `https://tidepool.example` | Use `https://example.com`. |
| The artist web app address | `https://artists.tidepool.example` | Use `https://artists.example.com`. |
| The support email | `help@tidepool.example` | Keep `support@example.com`. |
| A reverse-DNS prefix from a domain that the person owns | `com.tidepool` | Required for the iPhone app. A local Simulator build works with any prefix. |
| A logo and an app icon (PNG, 1024 × 1024 pixels) | `tidepool-icon.png` | Continue without them. In step 6, tell the person that the fork is not ready to publish. |

## 2. Change the name

The name has one central place on each side. Change these values first:

| File | What to change |
|---|---|
| `server/web/src/lib/product.ts` | `displayName`, `supportName`, `accountName`, `publicWebsiteUrl`, `supportEmail` |
| `server/api/src/lib/product.ts` | The same five values. Keep this file the same as the web file. |
| `ios/Packages/mx/Sources/Configuration/ProductInfo.swift` | `displayName`, `supportName`, `accountName` |
| `ios/project.yml` | `CFBundleName`, `CFBundleDisplayName` (the name under the icon on the Home Screen), and the `NSUserTrackingUsageDescription` text |
| `server/redwood.toml` | `title` under `[web]`, the name in the browser tab |

Do not edit the `Info.plist` files. `xcodegen` makes them from `ios/project.yml`, and git ignores them.

Some text has the name written in it. Change these too:

| File | Text |
|---|---|
| `ios/iOS/Views/Discover/Feed/FeedPostView.swift` | The share text that ends in "on MX" |
| `ios/iOS/Views/Discover/Artist/ArtistProfileView.swift` | The share text that ends in "on MX" |
| `identity/supabase/config.toml` | The SMS `template`, "Your MX code is …" |
| `server/api/src/graphql/products.sdl.ts` | "MAJR's share". After the change, run `yarn rw g types` in `server/`. |

Two tests expect the old name. Change the expected text to "Sell on" and the new name:

- `server/web/src/layouts/DashboardLayout/DashboardLayout.test.tsx`
- `server/web/src/lib/earnings.test.ts`

## 3. Change the web addresses

Find each address with this command in the repository root:

```bash
grep -rnE 'getmx\.app|majr\.app' server/web/src server/api/src ios/iOS ios/Packages/mx/Sources ios/ShareExtension ios/SongPreviewClip ios/project.yml
```

- Change `artists.getmx.app` to the artist web app address.
- Change each other `getmx.app` to the fan web address. This includes the share links, `CORS_ORIGINS` in `server/api/src/functions/graphql.ts`, and `case 'getmx.app':` in `server/web/src/lib/env.ts`.
- Change `https://media.majr.app` in `server/web/src/lib/env.ts` to the media address of the person. If they have no media host yet, use `https://media.example.com`.
- Change the `applinks:` and `appclips:` lines in `ios/project.yml` and in the three `*.entitlements` files.
- Leave `https://majr.app/problems/…` in `media-encoder/src/auth.ts`. It is an error type name, not an address that people open.

Local use does not change, because each local address uses `localhost`.

## 4. Change the bundle identifiers

The iPhone app uses `app.majr.mx` and names made from it. Change `app.majr` to the new prefix in each place:

| File | What to change |
|---|---|
| `ios/project.yml` | `bundleIdPrefix`, each `PRODUCT_BUNDLE_IDENTIFIER`, `CFBundleURLName`, `app.majr.mx.background-upload`, and the entitlement values, `app.majr.SharedItems` included. Also change the URL scheme `majr` in `CFBundleURLSchemes` to a short form of the new name. No code reads the scheme. |
| `ios/iOS/iOS.entitlements`, `ios/ShareExtension/ShareExtension.entitlements`, `ios/SongPreviewClip/SongPreviewClip.entitlements` | `group.app.majr.mx`, `merchant.app.majr.mx`, `app.majr.SharedItems`, and `app.majr.mx` |
| `ios/Packages/mx/Sources/AppCore/Defaults.swift`, `ios/iOS/Views/Education/Education.swift`, `ios/Packages/mx/Sources/GraphQLClient/Services/UploadService.swift` | `group.app.majr.mx` |
| `ios/Packages/mx/Sources/IdentityAuth/KeychainStorage.swift`, `ios/Packages/mx/Sources/GraphQLClient/Services/UploadService.swift` | `app.majr.mx` |
| `ios/Packages/mx/Sources/Purchasing/PaymentHandler.swift` | `merchant.app.majr.mx` |
| `server/api/src/lib/appStore.ts` | The `app.majr.mx` fallback for `APPLE_BUNDLE_ID` |

Use the same new value in each file. The app, the Share Extension, and the App Clip share data only when their group names agree.

Then run `xcodegen` in `ios/`.

The new identifiers make a new app in the Simulator. Sign in again there.

## 5. Change the logo and the app icon

| File | What it is |
|---|---|
| `ios/iOS/Assets.xcassets/AppIcon.appiconset/dial-1024.png` | The iPhone app icon |
| `ios/SongPreviewClip/Assets.xcassets/AppIcon.appiconset/dial-1024.png` | The App Clip icon |
| `server/web/public/favicon.png` | The browser tab icon |
| `server/web/public/images/majr_logo.png` | The logo on the Terms of Use page |
| `server/web/src/components/GraffitiLogo/GraffitiLogo.tsx` | The MX logo, drawn as SVG in the code |
| `ios/Packages/mx/Sources/Helpers/Resources/Brand.xcassets/Hub.imageset/hub.png` | The MX hub mark. The app shows it on the launch screen and in the app. |
| `ios/iOS/Assets.xcassets/LaunchHubs.imageset/launch-hubs@2x.png` and `launch-hubs@3x.png` | The MX hub marks on the launch screen |

Put the files of the person in these places. Keep each file name, or change each `filename` in the `Contents.json` next to it. If the person has no files, do not draw a logo for them. Leave the old files, and tell them in step 6.

## 6. Leave these items as they are

People do not see these identifiers. A change breaks sign-in, the local data, or the build.

| Item | Why it stays |
|---|---|
| `internalProductId` and `internalProductID` (`'majr'`) | The sign-in migrations in `identity/supabase/migrations/` use this key. |
| The database name `majr` in `DATABASE_URL` | The local data is in this database. |
| Environment names, such as `MAJR_PLATFORM_FEE_RATE` | `server/.env` and the code use these names. |
| `ios/Packages/mx`, `mx.xcodeproj`, and the Swift module `MX` | The project and the imports use these names. |
| `x-majr-signature`, `X-MX-Request-Token`, `majr-identity-auth`, and `X-Client-Name` | The server, the encoder, and the apps must agree on these values. |
| The App Store product IDs (`app.majr.songstory_699`, `app.majr.btsalbum_1299`) | `Store.swift`, `ios/iOS/majr.storekit`, and the server prices read them. Change them only when the person makes their own products in App Store Connect. |
| The notification name `app.majr.purchase.success` | It stays inside the app. |
| The Docker project names `mx` and `mx-identity` | `yarn start` and `yarn stop` use them. |
| The license files, `NOTICE`, and the copyright lines | The Apache License 2.0 requires them (section 4). The person can add their own copyright line. |

## 7. Check the result

1. Find each old value that is left. Run this command in the repository root. It skips comments, tests, and the items in step 6:

   ```bash
   grep -rnE '\bMX\b|MAJR|getmx\.app|app\.majr' server/web/src server/api/src server/redwood.toml identity/supabase/config.toml ios/iOS ios/Packages/mx/Sources ios/ShareExtension ios/SongPreviewClip ios/project.yml --exclude='*.test.*' --exclude=Info.plist --exclude='*.storekit' | grep -vE ':[0-9]+:[[:space:]]*(//|/\*|\*|#)|package: MX|project\.yml:[0-9]+:  MX:|songstory|btsalbum|MAJR_PLATFORM_FEE_RATE|purchase\.success|X-MX-Request-Token|X-Client-Name'
   ```

   When the rebrand is complete, the command shows nothing. Before the rebrand, it shows about 70 lines.

2. Run the tests that you changed, in `server/`:

   ```bash
   yarn rw test web --no-watch DashboardLayout earnings
   ```

3. Restart sign-in, so that it reads the new SMS text. In `server/`, run `yarn stop`, and then `yarn start`.
4. Open http://localhost:3000. Check the browser tab, the sign-in page, and the dashboard sidebar.
5. If Xcode is installed, run `xcodegen` in `ios/`. Then build the `iOS Local` scheme for a Simulator, and check the name under the app icon.

## 8. Tell the person the result

Tell the person, in plain words:

- What you changed.
- What they must still do before other people see the fork:
  - Add a logo and an app icon, if they gave none.
  - Write their Terms of Use in `server/web/public/markdown/tou.md`. The file has a placeholder now. Do not write legal text for them.
  - Replace the App Store ID `1634121602` in `ios/iOS/Views/VersionCheck.swift`, `ios/SongPreviewClip/SongPreviewClipApp.swift`, and `_applicationInternalID` in `ios/iOS/majr.storekit` when they have their own App Store listing.
  - Get the domain, and put the Apple site association files on it.
  - Read "Before you launch" and "What it costs to run" in `README.md`.
- That they can say that their app is "based on the MX source code".

Then offer to commit the change.
