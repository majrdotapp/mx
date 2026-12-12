# Why MX works the way it does

This file records the main design decisions in MX, by area. Each entry says what the code does now, why, and what that means for a change that you make today.

This file is not a history of changes. Where a design doc in this repository gives the full detail, the entry links to it. Where this file and the code disagree, the code is correct.

## How to read the labels

Each reason has one of two labels:

- **Recorded:** a written reason exists from the time of the decision. If the record is in this repository, the entry links to it. Otherwise the record is in notes that are not public, and this file gives the reason in full.
- **Best guess:** no written reason survives. The entry gives the most likely reason, from the code and its context. Check the code before you rely on it.

An AI assistant must treat a best guess as a guess, not as a fact.

## Contents

| Area | Decisions |
|---|---|
| [This snapshot](#this-snapshot) | One commit, archived, Apache-2.0, runs on one computer |
| [Architecture](#architecture) | Network services, rules on the server, one file for each provider, background jobs |
| [Sign-in](#sign-in) | Phone codes, a separate sign-in service |
| [Money and access](#money-and-access) | Two payment rails, entitlements, the server paywall, refunds |
| [Media](#media) | The upload path, paid media, the encoder worker |
| [iPhone app](#iphone-app) | Thin client, fixed identifiers, the feed, no GitHub builds |
| [Checks and upkeep](#checks-and-upkeep) | Local checks, ratchets, old runtime versions |

## This snapshot

### One repository, one commit, no history

- **What:** the four parts of MX are in one repository, in one first commit. The earlier git history is not here.
- **Why (recorded):** the closed service kept its code in separate private repositories. Their history holds internal material that is not for publication. One clean commit was the only safe way to publish the code.
- **For a change today:** there is no older history to find. Use the code, the docs, and this file.

### Archived, with no maintainer

- **What:** nobody maintains this code or answers issues.
- **Why (recorded):** the company that made MX closed. The code was published one time, so that other people can read it, run it, or fork it.
- **For a change today:** you own your copy. Fix what you need in your fork.

### Apache License 2.0 for all of MX

- **What:** every folder uses the Apache License 2.0. Each folder has its own copy of the license file.
- **Why (recorded):** the goal is the widest possible use, by anyone in music. A strong copyleft license protects a company that runs a hosted service from closed competitors, and no such company exists now. Apache-2.0 was chosen over MIT for its explicit patent grant, because nobody can give that grant after the company closes. Each folder has a copy, so a folder that you copy alone keeps its license.
- **For a change today:** you can use, change, and sell the code. Keep the license, the `NOTICE` file, and the copyright notice. The license does not cover the MX name or icon. Read [`TRADEMARKS.md`](TRADEMARKS.md).

### All of MX runs on one computer, with no outside accounts

- **What:** one command, `yarn start`, runs the API, the web app, the worker, the encoder, sign-in, and the file storage on your computer. Sign-in uses a fixed test phone number and a fixed code. No SMS, email, or payment goes out.
- **Why (recorded):** the goal was that a person with a fresh clone can run all of MX from the README alone. So each outside service is off when its key is empty, and local programs take the place of the hosted ones: the Supabase CLI for sign-in, MinIO for file storage, and a small stub for the encoder's key check.
- **For a change today:** keep this property. A new outside service must work, or turn itself off, when its key is empty. See [one file for each provider](#one-file-for-each-outside-provider-off-when-its-key-is-empty).

### The test phone number is +1 201 555 0123

- **What:** the local test number is in area code 201, not in the usual fake area code 555.
- **Why (recorded):** the phone number library in the iPhone app refuses numbers with area code 555. The local sign-in accepts only this number, with the code 123456.
- **For a change today:** if you change the test number, change it in `identity/supabase/config.toml` and `server/scripts/start.mjs`. Then change the docs that name it: `README.md`, `AGENTS.md`, `API.md`, and `ios/README.md`.

### No deployment files

- **What:** the repository has no files that put MX on a host.
- **Why (best guess):** the deployment files named the hosts and accounts of the closed service. In a fork they could only fail.
- **For a change today:** choose a host for each part. "Before you launch" in [`README.md`](README.md) lists the parts, and [`COSTS.md`](COSTS.md) estimates their cost.

## Architecture

### Three parts that talk over the network

- **What:** the server (API, web app, worker) calls the media encoder and the sign-in service over HTTP. It does not import their code.
- **Why (recorded):** in 2026 the encoder and the sign-in service became separate network services, so that more than one app could use them. The encoder knows nothing about any app's database: it takes a file, converts it, and returns a result. See [`media-encoder/README.md`](media-encoder/README.md).
- **For a change today:** you can replace a part, or fold it back into the server. To replace the encoder, keep the `/v1` contract, or change `server/api/src/lib/mediaEncoding.ts`. To replace sign-in, see [sign-in](#sign-in).

### Business rules live on the server, never in a client

- **What:** sign-in checks, the paywall, payments, and fees are in `server/api/src/services`. The web app and the iPhone app show what the API returns.
- **Why (recorded):** one place for each rule means that the web app and the iPhone app cannot disagree. The iPhone app does no access check of its own, on purpose. See section 6 of [`server/docs/paywall-and-entitlements.md`](server/docs/paywall-and-entitlements.md).
- **For a change today:** put a new rule in a service, not in a page or a screen. A gap in a service is a gap in both apps.

### One file for each outside provider, off when its key is empty

- **What:** each outside service (Stripe, Knock, Resend, Sentry, PostHog, Google Maps) has one file in `server/api/src/lib/`. The other code calls that file. When the key is empty, the service is off.
- **Why (recorded):** a clone must run with no accounts, and an empty key must not stop the server. One file for each provider also makes a provider easy to replace.
- **For a change today:** check the key before each call. Never throw an error when the file loads. To change a provider, edit its one file and the places that import it. [`AGENTS.md`](AGENTS.md) has this rule too.

### Calls to outside services run on the background worker

- **What:** work that calls an outside service after a user action goes into a BullMQ queue on Redis. The background worker does it, with retries. For example, the worker updates notifications when an artist publishes or deletes.
- **Why (recorded):** until September 2026, deletes, publishes, and sign-ups waited on these calls. A slow or failed outside service made the user wait or see an error. The queue removes that wait and retries the failed calls. One exception is on purpose: the Stripe webhook updates a purchase in the request itself, because a queue would put Redis in the path that makes a purchase durable.
- **For a change today:** put a new call to an outside service in a job in `server/api/src/jobs/`. Keep the purchase path out of the queue.

### RedwoodJS, GraphQL, Prisma, and Postgres

- **What:** the server is a RedwoodJS app. The API is GraphQL. Prisma maps the Postgres tables.
- **Why (best guess):** MX started in January 2022 as a small project. RedwoodJS gave a complete React, GraphQL, and Prisma setup in one framework, with little configuration.
- **For a change today:** RedwoodJS 6.6 and Prisma 5.7 are old major versions. Plan an upgrade before you put the server on the internet.

### One tool for errors, one tool for logs and analytics

- **What:** Sentry receives errors. PostHog receives logs and product analytics. Both are optional.
- **Why (recorded):** one tool for each job, with no overlap. Sentry has better detail on server errors, and PostHog holds both analytics and logs in one place. In the iPhone app, PostHog replaced Mixpanel.
- **For a change today:** in the iPhone app, report an event only through the `Analytics` module. See [`ios/AGENTS.md`](ios/AGENTS.md).

## Sign-in

### Phone number and SMS code only

- **What:** users sign in with a code that the service sends to their phone. There is no password and no email sign-in. The server requires a verified phone (`server/api/src/lib/identityUser.ts`).
- **Why (best guess):** fans used MX on their iPhones. A phone code needs no password, and it gives each account one real phone number.
- **For a change today:** each code is a paid SMS, and US carriers require a registration before you can send. To use email sign-in, change the web app, the iPhone app, and `identityUser.ts`. See "Before you launch" in [`README.md`](README.md).

### Sign-in is a separate Supabase Auth service

- **What:** Supabase Auth issues the sign-in tokens. The API checks each token with the service's public keys (ES256 and JWKS). The API does not store passwords or send codes.
- **Why (recorded):** in 2026, MX moved from its own sign-in code to one shared sign-in service, so that one service could serve more than one app. All accounts kept their IDs in the move.
- **For a change today:** any provider that signs ES256 tokens and publishes its keys can take its place. Map the two Supabase claims that the API reads: `phone_verified` and `is_anonymous`.

## Money and access

The full model is in [`server/docs/paywall-and-entitlements.md`](server/docs/paywall-and-entitlements.md). This section gives the decisions and their reasons.

### Two payment rails: StoreKit for songs, Stripe for tracks and posts

- **What:** on the iPhone, a fan buys a song with an App Store in-app purchase (StoreKit). A fan buys a track or a post with Apple Pay, through Stripe. On the web, Stripe Checkout handles artist plans and payments.
- **Why (recorded):** in-app purchases use fixed price tiers. Artists set any price for tracks and posts, and only Stripe can charge an arbitrary amount. See section 5 of the paywall doc.
- **For a change today:** each rail has its own fees and rules. The server computes each amount. Never take an amount from a client.

### A song purchase covers everything under the song

- **What:** a purchase makes one `Entitlement` row. A song purchase covers every post and track of that song. A post or track purchase covers only that item.
- **Why (recorded):** one row for each song keeps a song purchase simple. So every access check needs two parts: "owns the song" or "owns the item". A check with only one part locks out a buyer. See section 1 of the paywall doc.
- **For a change today:** when you add an access check, check both parts.

### The server filter is the paywall

- **What:** the resolvers return paid content only to users who own it. `@requireAuth` means "signed in", not "paid".
- **Why (recorded):** a GraphQL directive cannot check a purchase. So the purchase check must be in the resolver. The iPhone app shows exactly what the server returns. See sections 2 and 6 of the paywall doc.
- **For a change today:** a new field with paid content needs a purchase check in its resolver.

### A purchase fails closed, and the server can grant it two times safely

- **What:** if the server cannot verify a purchase, it grants nothing. `completeTransaction` is idempotent. The Stripe webhook can also complete a purchase.
- **Why (recorded):** StoreKit delivers the same purchase again when the app starts, so the server receives it more than one time. The webhook makes sure that a charge always gives access, even if the app stops before it reports the purchase. Both paths use the same code, so a purchase cannot count two times. See section 5 of the paywall doc.
- **For a change today:** keep `completeTransaction` idempotent. Keep one grant path for all rails.

### One live entitlement for each user and item, in SQL

- **What:** three partial unique indexes allow one live entitlement for each user and song, track, or post. A refund soft-deletes the entitlement.
- **Why (recorded):** two first purchases can race, and only the database can stop the second one. The index is partial, on rows that are not deleted, so a refunded buyer can buy again. Prisma cannot express a partial index, so the indexes are in a SQL migration.
- **For a change today:** do not add these as `@@unique` in `schema.prisma`.

### Refunds arrive as events

- **What:** App Store Server Notifications and Stripe webhooks tell the server about refunds and lost disputes. One function applies them: it marks the sale as refunded and removes access.
- **Why (recorded):** a purchase proof cannot show a later refund. A refund arrives only as an event.
- **For a change today:** register both endpoints with Apple and Stripe before your first sale. Partial refunds do not remove access, on purpose.

### Earnings are recorded, but there is no payout step

- **What:** the server records what each artist earns. It does not pay artists.
- **Why (best guess):** payouts stayed a manual step outside this code.
- **For a change today:** plan how you pay artists, and how you handle tax forms, before the first sale.

## Media

### Uploads go to storage first, then to the encoder

- **What:** the apps upload files to S3-compatible storage. The storage sends an event to the API's `/filedrop` function. The API sends the file to the encoder, and the encoder calls the API back with the result.
- **Why (best guess):** large files go straight to storage, so they do not pass through the API. The encoder can take as long as it needs, because nobody waits on the upload request.
- **For a change today:** if you use a different storage provider, it must send each new upload event to `/filedrop`. MinIO does this with a webhook.

### Video becomes HLS, audio becomes AAC, images become WebP

- **What:** the encoder converts video to HLS in several sizes, audio to AAC, and images to WebP.
- **Why (best guess):** HLS lets the iPhone app change the video quality to match the network. AAC and WebP are small files that iPhones and browsers play or show natively.
- **For a change today:** the iPhone app and the web app expect these formats. If you change a format, change the players too.

### Paid media is not signed yet

- **What:** the API returns a plain storage path for each media file. The only protection for a paid file is that the API does not give its path to a user who has not paid. Each path starts with a random ID, so nobody can guess it.
- **Why (recorded):** the code that reads signed URLs is in place, but it is off. The storage part is not built. The doc records why: a signed URL protects a file only if the file is in storage that the open URL cannot reach. See [`server/docs/paid-media-url-signing.md`](server/docs/paid-media-url-signing.md).
- **For a change today:** a buyer can share the path of a paid file. Before you sell media, decide whether to finish this work. Follow the rule in the doc: protection depends on where the file is, not on the URL.

### The encoder worker stops when it has no work

- **What:** the encoder worker starts when a job arrives and stops when the queue stays empty. A timer in the encoder API makes sure that a worker runs while work waits.
- **Why (recorded):** a worker that runs all the time cost too much for the amount of work. See "Scale-to-zero worker" in [`media-encoder/README.md`](media-encoder/README.md).
- **For a change today:** this start and stop code is for the Fly.io host, and it is off unless its secrets are set. On a different host, run the worker all the time, or use that host's own way to start and stop it.

## iPhone app

### A thin client of the GraphQL API

- **What:** the iPhone app gets all of its data and rules from the GraphQL API. It does no access check of its own.
- **Why (recorded):** one set of rules, on the server, for both apps. See [business rules](#business-rules-live-on-the-server-never-in-a-client).
- **For a change today:** change the API first. Then change the screen.

### Some identifiers never changed

- **What:** the bundle identifier, the app group, the keychain group, the merchant ID, and the in-app purchase IDs stayed the same through every rename of the app.
- **Why (recorded):** a change to one of them breaks something for current users: updates, saved sign-ins, Apple Pay, or paid content. See "Stable identifiers" in [`ios/AGENTS.md`](ios/AGENTS.md).
- **For a change today:** a public fork is a new app, so it must change all of them, one time, before its first release. The [rebrand skill](.claude/skills/rebrand/SKILL.md) does this. After your first release, do not change them again.

### The Xcode project is generated

- **What:** `ios/project.yml` defines the targets and schemes. `xcodegen` makes `mx.xcodeproj` from it.
- **Why (best guess):** a text file is easier to read and change than an Xcode project file, and it causes fewer merge conflicts.
- **For a change today:** run `xcodegen` in `ios/` after you add or remove a file. Do not edit `mx.xcodeproj` by hand.

### The feed shows a song only after it gets a release date

- **What:** a song appears in the iPhone feed only when its `released_at` date is set. The web app's **Release** switch does not set it. In the closed service, an admin set it.
- **Why (best guess):** a person checked each song before fans saw it.
- **For a change today:** use the admin-only `publishSong` operation, or the SQL command in README Step 8. To let artists publish on their own, change the **Release** switch so that it sets the date.

### An App Clip and a Share Extension

- **What:** the App Clip opens a song preview from a link, with no full install. The Share Extension adds images, video, and audio from other apps, such as Photos.
- **Why (best guess):** the App Clip lets a fan hear a song from a shared link at once. The Share Extension lets an artist post from the phone.
- **For a change today:** both need their own identifiers in a fork. The rebrand skill changes them.

### No GitHub Actions builds for the iPhone app

- **What:** no GitHub workflow builds or tests the iPhone app. Releases went through Xcode Cloud (`ios/ci_scripts/`).
- **Why (recorded):** on a private repository, a macOS runner costs ten times as much as a Linux runner. The build that mattered was the one that a person ran before a merge.
- **For a change today:** on a public repository, GitHub runners are free, so you can add a workflow if you want one.

## Checks and upkeep

### Four checks that you run, with ratchets for old errors

- **What:** no CI runs the checks. You run four checks before a commit: the API tests, the web tests, a lint ratchet, and a type ratchet. The server has 105 old TypeScript errors. The file `server/.github/workflows/test.yml` is from the old server repository. GitHub does not run it, because it is not in the root `.github/` folder.
- **Why (recorded):** the ratchets let the code keep its old errors and still block new ones. A ratchet fails only when a change adds an error. See [`server/AGENTS.md`](server/AGENTS.md).
- **For a change today:** after you fix old errors, update the baseline, so that the errors cannot come back.

### Old runtime versions were not upgraded

- **What:** the server uses Node.js 20, RedwoodJS 6.6, and Prisma 5.7. Node.js 20 reached its end of life in April 2026.
- **Why (best guess):** the code was published one time, on a short schedule, with no work after the release. An upgrade of three major versions was too large for that schedule.
- **For a change today:** upgrade before you put MX on the internet. Upgrade one part at a time, and run the four checks after each step.
