# Architecture

This file explains how the parts of MX connect. For the reasons behind each design rule, read [`DECISIONS.md`](DECISIONS.md). For each address and operation, read [`API.md`](API.md).

## Parts and connections

```mermaid
flowchart LR
  web["Artist web app<br/>server/web, port 3000"]
  ios["iPhone app<br/>ios/"]
  auth["Sign-in<br/>Supabase Auth, port 54321"]
  api["MX API<br/>server/api, port 3001"]
  worker["MX worker<br/>BullMQ"]
  db[("Postgres<br/>port 5432")]
  redis[("Redis<br/>port 6379")]
  s3[("MinIO file storage<br/>port 9000")]
  enc["Media encoder API<br/>media-encoder, port 8080"]
  encw["Encoder worker<br/>ffmpeg"]

  web -- "phone code" --> auth
  ios -- "phone code" --> auth
  web -- "GraphQL + token" --> api
  ios -- "GraphQL + token" --> api
  api -- "keys (JWKS)" --> auth
  api --> db
  api -- "jobs" --> redis
  worker --> redis
  worker --> db
  web -- "upload with a signed URL" --> s3
  ios -- "upload with a signed URL" --> s3
  s3 -- "new upload (webhook)" --> api
  api -- "encode request" --> enc
  enc --> redis
  encw --> redis
  encw -- "read source, write renditions" --> s3
  encw -- "signed result (callback)" --> api
  ios -- "stream media" --> s3
```

| Part | Folder | What it does |
|---|---|---|
| Artist web app | `server/web` | Artists make projects, upload media, write posts, release songs, and see earnings. Admins manage accounts. |
| iPhone app | `ios/` | Fans see a feed of posts, listen to songs, follow artists, and buy paid extras. It also has a Share Extension and an App Clip. |
| MX API | `server/api` | The GraphQL API and the HTTP functions. All business rules are here: access, paywall, payments, and media state. |
| MX worker | `server/api/src/jobs` | Background jobs on Redis: calls to outside services, and a sweep that finds stuck uploads. |
| Sign-in | `identity/` | Supabase Auth. It sends a code to a phone number, and it signs ES256 tokens. |
| Media encoder | `media-encoder/` | A separate service. It converts audio to AAC, video to HLS, and images to WebP. |

The API never trusts a client for business rules. The web app and the iPhone app are thin clients of the same GraphQL API.

## Main flows

### Sign-in

1. The client sends a phone number to Supabase Auth. Supabase Auth sends a code by SMS. Locally, the test number `+1 201 555 0123` uses the code `123456`, and no SMS goes out.
2. The client sends the code back, and gets an ES256 token.
3. The client sends the token with each GraphQL request.
4. The API checks the token with the public keys of Supabase Auth (`server/api/src/lib/identity.ts`). It finds or makes the user row (`server/api/src/lib/identityUser.ts`).

### Upload and encoding

1. The web app calls the `createUploads` mutation. The API makes an upload row and returns a signed upload URL. The web app then puts the file in the upload bucket.
2. MinIO calls the API function `filedrop` (`server/api/src/functions/filedrop`) for each new file.
3. The API sends an encode request to the media encoder (`server/api/src/lib/mediaEncoding.ts`).
4. The encoder worker reads the file, runs ffmpeg, and writes the renditions to the public media bucket. Paid media goes there too. Read "Paid media is not signed yet" in [`DECISIONS.md`](DECISIONS.md).
5. The encoder calls the API function `encodingCallback` with a signed result. The API makes the audio, video, or image row, and marks the post or the track ready.
6. If a callback does not arrive, the worker job `encodingSweeper` asks the encoder for the result.

The encoder contract is in [`media-encoder/README.md`](media-encoder/README.md).

### Release and purchase

1. The artist turns on **Release** for a project. A project shows in the iPhone feed only after its release date is set. Read "Known limits" in [`AGENTS.md`](AGENTS.md).
2. A fan sees free posts. Paid posts and paid songs need an entitlement.
3. On the web, Stripe Checkout sells the item. The function `stripe-webhooks` records the sale. In the iPhone app, StoreKit sells it. The API checks the App Store transaction, and the function `appStoreNotifications` receives later changes.
4. The API records a transaction and an entitlement. The earnings page reads the transactions.

The rules for tiers, entitlements, and paid media are in [`server/docs/paywall-and-entitlements.md`](server/docs/paywall-and-entitlements.md) and [`server/docs/paid-media-url-signing.md`](server/docs/paid-media-url-signing.md).

## Data model

The schema is [`server/api/db/schema.prisma`](server/api/db/schema.prisma). These are the main tables:

| Area | Tables |
|---|---|
| People | `User`, `Artist`, `ArtistMember` (which users manage which artist), `FanProfile`, `Contact` |
| Projects and media | `Song` (a project), `Track`, `Post`, `Image`, `Video`, `Audio`, `LyricSection`, `Commentary`, `CommentaryAudio`, `Upload` |
| Fans | `ArtistFollow`, `SongFollow`, `DeviceToken`, `ProjectFeedEvent` |
| Money | `Product`, `Transaction`, `Entitlement` |
| App control | `SupportedClient`, `ClientVersionRule`, `AccountDeletionRequest` |

The sign-in service has its own database. Its migrations are in `identity/supabase/migrations/`.

## Generated code

| Generated file | Source | Command |
|---|---|---|
| GraphQL types for the server (`server/web/types/graphql.d.ts`, `server/api/types/graphql.d.ts`) | `server/api/src/graphql/*.sdl.ts` | `yarn rw g types` in `server/` |
| Prisma client | `server/api/db/schema.prisma` | `yarn rw prisma generate` in `server/` (`migrate dev` runs it too) |
| The Xcode project (`ios/mx.xcodeproj`) and the Info.plist files | `ios/project.yml` | `xcodegen` in `ios/` |

Do not edit generated files. Change the source, and run the command again. Git ignores these files.
