# MX

MX was a music app for independent artists. Artists used the web app to upload songs, write posts, and sell paid extras. Fans used the iPhone app to listen, to follow artists, and to buy.

![The MX iPhone app: the feed, an artist page, the song player, and the Dial](docs/images/iphone-app.webp)

![The MX artist dashboard: a project with its posts](docs/images/dashboard-project.webp)

The screenshots show the demo data that comes with this repository. The artists, songs, pictures, and sales are fictional. [`docs/images/README.md`](docs/images/README.md) tells how to make the screenshots again.

## Where MX came from

*A new music experience for authentic, artistic storytelling.*

majr was founded in April 2021 with the mission of improving the economics for musicians. To bring this to life, we created MX (a new ‘Music Experience’), which was like VH1’s ‘Behind the Music’ in an app. For fans, MX brought you inside the stories of your favorite songs. For artists, we designed the platform to celebrate the creative process so artists could focus on making music instead of posting social content. There was no AI, no algorithms and no advertising. Artists could share freely or sell individual content like digital merch and didn’t have to open the app to share content.

We operated for five years with promising traction: artists who used MX saw ~13% superfan activation with average sessions lasting 14 minutes. Our monetized product, ‘Song Stories’, sold better on MX than comparable offerings on Bandcamp and Patreon. Despite this, we were unable to raise the funds necessary to continue operating. Without significant capital, we could not scale to larger catalogues, which consumers expect.

What piracy (Napster) did to the music industry can never be undone. And so a new future for music must be boldly declared by those who lead the industry, namely artists. If not for them, then for the next generation of artists coming up.

MX is great and so we decided to open source the entire experience and add a ton of context so anyone, any builder, any vibe coder or any curious musician could point their Claude or ChatGPT at this repo and get going: no technical experience needed. Licensed under Apache 2.0, the world is free to do what it wants without obligation to contribute changes back. Change will come to the music industry and we’re just super grateful to have been some small part of that.

## What you can do with it

- Run a complete music marketplace on one computer in about 15 minutes, with sample artists, songs, and sales.
- Learn how a real product handles uploads, media encoding, phone sign-in, paid content, and in-app purchases.
- Fork it to run your own marketplace: for your own music, for a group of artists, or for a local scene.

| Part | What it does |
|---|---|
| iPhone app | Fans see a feed of artist posts, play songs, read lyrics, follow artists, and buy paid songs. |
| Artist web app | Artists make projects, upload songs, photos, and videos, release songs, and see their earnings. |
| API and worker | A GraphQL API for both apps. A background worker sends notifications and does scheduled work. |
| Media encoder | Converts each upload to streaming formats: video to HLS, audio to AAC, and images to WebP. |
| Sign-in | Phone-number sign-in with a one-time code, through Supabase Auth. |

[`ARCHITECTURE.md`](ARCHITECTURE.md) shows how the parts connect.

## Status: archived

The MX service closed on December 8, 2026. This repository is a copy of its source code, made for people who want to read it, run it, or fork it.

- Nobody maintains this code.
- Nobody reads or answers issues, pull requests, bug reports, or security reports.
- For an essential question about MX, email Jacob Berger, who helped build MX, at [jacobadamberger@gmail.com](mailto:jacobadamberger@gmail.com). They answer as a volunteer, so a reply can take time.
- The code is a single snapshot. It has no earlier git history.

## What is in this repository

| Folder | What it contains | License |
|---|---|---|
| [`server/`](server/) | The API, the artist web app, and the background worker. RedwoodJS, Node 20, and Postgres. | Apache-2.0 |
| [`ios/`](ios/) | The iPhone app, its Share Extension, and its App Clip. Swift and SwiftUI. | Apache-2.0 |
| [`media-encoder/`](media-encoder/) | The service that converts uploads into streaming media: video to HLS, audio to AAC, and images to WebP. Node, ffmpeg, and Redis. | Apache-2.0 |
| [`identity/`](identity/) | The sign-in configuration and the database migrations for Supabase Auth. Sign-in uses a code sent to a phone number. | Apache-2.0 |

## Find your way

| To do this | Read this |
|---|---|
| Run all of MX on your computer, with one command | [Get started](#get-started) |
| Learn how the parts connect | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Change MX with an AI coding assistant | [Change MX with an AI assistant](#change-mx-with-an-ai-assistant), and [`AGENTS.md`](AGENTS.md), the guide that the assistant reads |
| Send a change, or report a security problem | [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`SECURITY.md`](SECURITY.md). Nobody reviews them, because the project is archived. |
| Give your fork its own name, logo, and app icon | The [rebrand skill](.claude/skills/rebrand/SKILL.md), and [`TRADEMARKS.md`](TRADEMARKS.md) |
| Find a web page, an API endpoint, or a local service | [`API.md`](API.md) |
| Plan a budget | [What it costs to run](#what-it-costs-to-run), and the full estimate in [`COSTS.md`](COSTS.md) |
| Connect real payment, SMS, and notification providers | [Use your own providers](#use-your-own-providers) |
| Put MX on the internet | [Before you launch](#before-you-launch) |
| Learn why MX works the way it does, before you change a design rule | [`DECISIONS.md`](DECISIONS.md) |
| Learn the server | [`server/README.md`](server/README.md), [`server/AGENTS.md`](server/AGENTS.md), and the design notes in [`server/docs/`](server/docs/README.md) |
| Learn the iPhone app | [`ios/README.md`](ios/README.md), [`ios/AGENTS.md`](ios/AGENTS.md), and [`ios/DOCUMENTATION.md`](ios/DOCUMENTATION.md) |
| Learn the media encoder | [`media-encoder/README.md`](media-encoder/README.md) |

## Get started

All of MX runs on one computer: the API, the artist web app, the background worker, the media encoder, sign-in, and the iPhone app in the Simulator. You need no outside accounts. No SMS, email, or payment goes out.

The first start takes 5 to 20 minutes. The time depends on your network and your computer. Most of that time is downloads and the file storage build. After that, MX starts in less than one minute.

### What you need

| You need | For | Notes |
|---|---|---|
| A Mac | All of MX | Linux works for all parts except the iPhone app. |
| Docker Desktop | The databases, sign-in, the file storage, and the encoder | Start it before you start MX. It asks you to approve its setup. |
| Git and Node.js 20 | The MX commands | An AI assistant can install them for you. |
| Xcode, with an iOS Simulator | The iPhone app and its share sheet | Install Xcode yourself from the Mac App Store, because it needs your Apple ID. Open it once, and add the iOS platform. You do not need Xcode for the web part. |
| About 20 GB of free disk space | MX (10 GB) and the iPhone app build (10 GB) | Xcode needs more space for itself. Without the iPhone app, 10 GB is enough. |
| An AI coding assistant (optional) | Help to run and change MX | For example, Claude Code, Codex, Gemini CLI, or Cursor. See [Change MX with an AI assistant](#change-mx-with-an-ai-assistant). |

Step 1 gives the commands that check each tool.

### Quick start

If you already have Docker, Node.js 20, and Yarn, run these commands:

```bash
git clone https://github.com/majrdotapp/mx.git
cd mx/server
yarn install
yarn start
```

`yarn start` checks Node.js, Docker, and the ports. Then it makes the local secrets, starts each service, and adds the tables and the demo data. Last, it starts MX. You can run it again at any time: it keeps the work that is already done.

When the terminal shows **MX is running**, open http://localhost:3000. Sign in with the phone number **+1 201 555 0123** and the code **123456**. You are the artist **Harbor Lights**, with two songs and seven sales.

Steps 3 to 7 below do the same work, one command at a time. Use them to learn what each part does, or when `yarn start` stops with an error.

### Commands

Run these commands in the `server/` folder.

| Command | What it does |
|---|---|
| `yarn doctor` | Checks Node.js, Docker, the ports, Xcode, and XcodeGen. It changes nothing. |
| `yarn start` | Does every setup step, and then starts MX. Safe to run again. |
| `yarn stop` | Stops MX: the web app, the API, the worker, the databases, the file storage, the encoder, and sign-in. Your data stays. |
| `yarn reset --yes` | Deletes all local data. Without `--yes`, it tells what it deletes and stops. |
| `yarn test` | Runs the API and web app tests. Postgres must run (`yarn docker`). |
| `yarn ios` | Makes the Xcode project and opens it. macOS only. |

### The demo data

The demo data is fictional. The three artist pictures are photos that their owner gave to MX. [`server/scripts/demo-media.sh`](server/scripts/demo-media.sh) made the other pictures and the 30-second songs. All of the demo media uses the Apache License 2.0, so you can share and change it.

| What | Demo data |
|---|---|
| Your account | The artist **Harbor Lights**, phone **+1 201 555 0123**, code **123456** |
| Artists | Harbor Lights, Neon Orchard, and The Quiet Hours |
| Songs | Four released songs. "Lantern Hours" costs $6.99. The others are free. |
| Feed | Seven posts with pictures, in the iPhone feed |
| Fans and sales | Eight fans, and seven sales of "Lantern Hours" in the last month |

The demo data is in [`server/api/db/seed/demo.ts`](server/api/db/seed/demo.ts).

![The Earnings page for the demo artist](docs/images/dashboard-earnings.webp)

### Step 1: Install the tools

| Tool | Check that you have it | How to get it |
|---|---|---|
| Git | `git --version` | macOS: `xcode-select --install`. Linux: your package manager. |
| Docker with Compose v2 | `docker compose version` | [Docker Desktop](https://www.docker.com/products/docker-desktop/) on macOS. Docker Engine on Linux. |
| Node.js 20 | `node --version` shows `v20.x` | `brew install node@20`, or `nvm install 20`. This snapshot was tested with Node.js 20 only. |
| Yarn | `yarn --version` | `npm install -g yarn`. Any version works, because the repository includes Yarn 3.6.1. |
| XcodeGen (iPhone app only) | `xcodegen --version` | `brew install xcodegen` |
| Xcode (iPhone app only) | `xcodebuild -version` | The Mac App Store. This snapshot was built with Xcode 27.2. |

You also need these:

- macOS or Linux. The iPhone app needs macOS.
- About 20 GB of free disk space, plus the space for Xcode. MX uses about 10 GB: 4.5 GB of Docker images, 3.5 GB of Docker build cache, and 2.5 GB of packages and package caches. The iPhone app build needs about 10 GB more. Docker Desktop has its own disk limit: see **Settings > Resources**.
- These free ports: 3000, 3001, 5432, 6379, 8080, 9000, 9001, 54321, and 54322.

To find the program that uses a port, run `lsof -nP -iTCP:5432 -sTCP:LISTEN`. Change `5432` to the port that you check.

Start Docker Desktop before you continue.

### Step 2: Get the code

```bash
git clone https://github.com/majrdotapp/mx.git
cd mx/server
```

Run all of the server commands in this guide from the `server/` folder.

If you use nvm, run `nvm use`. The `server/.nvmrc` file selects Node.js 20.

### Step 3: Install the packages and make the local secrets

**CAUTION:** The secrets from `yarn setup` are for your computer only. Do not use them on a server that other people can reach.

```bash
yarn install
yarn setup
```

- `yarn install` gets the Node.js packages. It takes one to three minutes.
- `yarn setup` writes the local secrets to `server/.env`. It also writes the sign-in signing key to `identity/supabase/signing_keys.json`. It keeps the values that are already there, so you can run it again.

Git ignores both files. Do not commit them.

### Step 4: Start sign-in

```bash
npx supabase@2.118.0 start --workdir ../identity
```

This command starts Supabase Auth on port 54321 and applies the sign-in migrations. The first time, it downloads about 2.5 GB of Docker images. When it finishes, it shows the local URLs.

### Step 5: Start the databases, the file storage, and the encoder

```bash
yarn docker
```

This command builds and starts Postgres, Redis, MinIO (the file storage), and the media encoder. MinIO builds from its source code, so the first build takes 5 to 10 minutes.

To check the result, run `docker compose ps`. The `appdb`, `redis`, `minio`, `keymap`, `encoder`, and `encoder-worker` services show `running`. The `miniosetup` service makes the storage buckets and the default images, and then it stops. That is correct.

### Step 6: Make the tables and the demo data

```bash
yarn rw prisma migrate deploy
yarn rw exec seed
```

- `migrate deploy` makes the database tables.
- `seed` adds [the demo data](#the-demo-data). It skips the rows that are already there, so you can run it again.

Step 4 also made the demo sign-in account, from [`identity/supabase/seed.sql`](identity/supabase/seed.sql).

### Step 7: Start MX

```bash
yarn dev
```

This command starts the artist web app on port 3000, the API on port 3001, and the background worker. Keep this terminal open. When the terminal shows no new lines, open http://localhost:3000.

### Step 8: Use MX on the web

1. Open http://localhost:3000.
2. Type the phone number `2015550123`, then click **Login**. Only this test number can sign in, because no SMS is sent.
3. Type the code **123456**. The dashboard opens the project "Slow Tide" by Harbor Lights.
4. Click **Earnings** to see the demo sales.
5. To add your own song, click **New Project**. Then click **Add media**, and upload an audio file. The encoder converts it in a few seconds.
6. Add a photo or a video to the same project.
7. Turn on **Release**.
8. Publish the song to the iPhone app's feed. In the live service, an admin did this step. Open a second terminal in the `server` folder, and run this command:

   ```bash
   docker compose exec appdb psql -U postgres -d majr -c "UPDATE song SET released_at = now() WHERE released_at IS NULL AND status = 'RELEASED' AND deleted_at IS NULL;"
   ```

   The command shows `UPDATE` and the number of songs that it published. The demo songs are already published.

### Step 9: Use MX in the iPhone Simulator

A Simulator build needs no Apple developer account. Keep `yarn dev` open while you use the app.

```bash
yarn ios
```

This command runs `xcodegen` in `ios/`, and then opens `mx.xcodeproj` in Xcode.

1. In Xcode, select the **iOS Local** scheme.
2. Select an iPhone Simulator.
3. Select **Product > Run**. The first build downloads the Swift packages and takes several minutes.
4. Tap the phone number field. Type `2015550123`, then tap **Next**.
5. Type the code **123456**.
6. Tap **Skip** on the profile screen.
7. Answer the notification and tracking questions. Either answer works. If the app still holds an old sign-in, these questions show before step 4.
8. Tap the screen to close each swipe hint. The feed shows the demo posts.
9. Swipe up to go to the next post. Tap **Artist** or **Song** at the side of a post to open the artist or the song.
10. Tap **Listen** to play the song.

The `iOS Local` scheme connects to the API, to sign-in, and to the file storage on this Mac. For a real iPhone, read [`ios/README.md`](ios/README.md).

### Step 10: Share a photo to a song, as an artist

Artists used the iPhone share sheet to post a photo or a video to a song, from the Photos app. The demo account is the artist Harbor Lights, so it can share. The share sheet accepts photos, videos, and audio files.

1. Do Step 9 first. The share sheet uses the sign-in of the MX app.
2. Add a photo to the Simulator. In a Mac terminal, run this command. Change the path to your own photo or video:

   ```bash
   xcrun simctl addmedia booted ~/Pictures/photo.jpg
   ```

3. Open the **Photos** app in the Simulator. It is not on the first home screen, so run this command:

   ```bash
   xcrun simctl launch booted com.apple.mobileslideshow
   ```

4. Open the photo. Tap the **Share** button.
5. Tap **MX** in the row of apps. If MX is not in the row, tap **More**.
6. The **Share on MX** screen shows the artist **Harbor Lights** and the project **Slow Tide**. To post to a different song, tap **Project**.
7. Type a caption. Leave **Sell** off, because selling needs Stripe. Tap **Post**.
8. Close MX, and open it again. Find **Slow Tide** with the search field, and tap **Dial**. The new post shows at today's date.

A fan account cannot share. Its share sheet says that only artists with a song can share.

### Local addresses

While `yarn dev` runs, you can open these addresses. [`API.md`](API.md) lists all of them.

| What | Address | Notes |
|---|---|---|
| Artist dashboard | http://localhost:3000/projects | Make projects, upload media, write posts, and release songs. MX opens this page after sign-in. |
| Earnings | http://localhost:3000/earnings | The artist's sales and earnings. Before the artist can sell, this address opens Sell on MX. |
| Sell on MX | http://localhost:3000/account?tab=subscriptions | The artist plans. The plans come from Stripe. Without Stripe keys, the list is empty. |
| Artist profile | http://localhost:3000/profile | Profile photo or video, website, email, and phone number. |
| Account | http://localhost:3000/account | The artist's name and address. |
| Admin | http://localhost:3000/admin | Admins only. See all artists and accounts, and delete them. |
| API and GraphQL Playground | http://localhost:3001/graphql | The web app and the iPhone app use the API. Open the address in a browser to try API operations. |
| File storage console | http://localhost:9001 | User `minio-root-user`, password `minio-root-password`. |
| MX database | `docker compose exec appdb psql -U postgres -d majr` | Run this command in the `server` folder. |

The app adds the artist slug to these addresses. For example, `/projects` opens `/projects/harbor-lights` for the demo artist.

To make your test account an admin, run this command in the `server` folder. Then reload the page. The sidebar then shows an **Admin** link.

```bash
docker compose exec appdb psql -U postgres -d majr -c "UPDATE user_ SET roles = 'ADMIN' WHERE phone = '+12015550123' AND deleted_at IS NULL;"
```

### Stop MX

In the `server` folder, run this command. It stops the web app, the API, the worker, the databases, the file storage, the encoder, and sign-in:

```bash
yarn stop
```

You can also press Control-C in the terminal of `yarn start`, and then run `yarn stop`.

Your data stays. To start MX again, run `yarn start`.

### Delete all local data

**CAUTION:** These commands delete all local accounts, songs, and uploads. You cannot get them back.

Stop `yarn start` first. Then run this command in the `server` folder:

```bash
yarn reset --yes
```

To start again with only the demo data, run `yarn start`.

### If something fails

Run `yarn doctor` first. It names most causes.

| Problem | What to do |
|---|---|
| A port is in use. | Find the program with `lsof` (see Step 1). Stop it, or stop the other Docker containers. Then run the command again. |
| A command fails, and `node --version` does not show `v20`. | Install Node.js 20, or run `nvm use` in `server/`. Then run `yarn install` again. |
| An error shows "No space left on device", or the file storage says that it "has reached its minimum free drive threshold". | Docker has no free disk space. Run `docker system df` to see the use. Run `docker builder prune` to delete the build cache, or increase the disk limit in Docker Desktop (**Settings > Resources**). Then run `yarn start` again. |
| A download shows "Rate exceeded" or "toomanyrequests". | The image registry limits downloads. The Supabase CLI tries again by itself. If `yarn start` stops, wait five minutes, and then run it again. |
| A command shows "Cannot connect to the Docker daemon". | Start Docker Desktop. Then run the command again. |
| An upload stays in "processing". | Make sure that `yarn dev` runs. The encoder sends its result to the API on port 3001. |
| `yarn rw exec seed` stops with an error. | Run it again. It skips the rows that it already added. |
| The `.env` file is lost. | Run `yarn setup` again. Then run `yarn docker` again, so that MinIO gets the new upload token. |
| The iPhone feed does not show your song. | Do Step 8, item 8. Then close the app, and open it again. |
| The iPhone feed is empty. | Make sure that `yarn start` (or `yarn dev`) runs. Then run `yarn rw exec seed` in `server/`. |
| Pictures do not load on the web or in the Simulator. | Make sure that MinIO runs: `docker compose ps minio`. Then open http://localhost:9000/public/demo/slow-tide.webp. |
| The iPhone app shows an old picture after you change a demo picture. | The app keeps pictures in a cache by their address. Delete the app from the Simulator, and run it again. |
| The new post from the share sheet does not show in the iPhone app. | The app loads the posts of a song when it starts. Close MX, and open it again. |
| The share sheet says that only artists with a song can share. | Sign in to the MX app as the demo artist (Step 9). A fan account cannot share. |
| The iPhone **Next** button stays off. | Type the ten digits only: `2015550123`. The app adds the +1. |
| Sign-in shows no code field, or says to wait. The iPhone app says that a code was sent less than a minute ago. | Local sign-in sends one code to a phone number every 60 seconds (`max_frequency` in `identity/supabase/config.toml`). This limit also applies when you sign in on the web and then on the iPhone. Wait one minute, then try again. |
| The output of `yarn start` shows `[vite] http proxy error` and `ECONNREFUSED`. | The web app started before the API. These lines stop when the API is ready. Wait for "MX is running". |

## Change MX with an AI assistant

You do not need to be a programmer to run or change MX. An AI coding assistant, such as Claude Code, Codex, Gemini CLI, or Cursor, can run the commands, change the code, and explain each result.

The file [`AGENTS.md`](AGENTS.md) tells the assistant how MX works, where to make each change, and how to check it. Most AI coding tools read it first. [`CLAUDE.md`](CLAUDE.md) points Claude Code to the same file, and [`GEMINI.md`](GEMINI.md) points Gemini CLI to it.

1. Install the tools in [What you need](#what-you-need). The assistant can install Git and Node.js, but you install Docker Desktop and Xcode yourself.
2. Install an AI coding assistant. Claude Code is at https://claude.com/claude-code.

   **New to AI assistants?** In December 2026, two coding assistants are free, with usage limits:

   - **Codex**, from OpenAI, is in the free ChatGPT plan. Check https://chatgpt.com/pricing.
   - **Gemini CLI**, from Google, is free when you sign in with a Google account. It is at https://github.com/google-gemini/gemini-cli.

   Claude Code needs a paid Claude plan, from $20 a month. Check https://claude.com/pricing. Plans and prices change.

3. Start the assistant in the `mx` folder.
4. Copy one of these prompts, or tell the assistant what you want in your own words.

| Goal | Prompt |
|---|---|
| Run MX | "Get MX running on my computer with the demo data. Tell me what to open, and how to sign in. Then start the iPhone app in the Simulator." |
| Learn how MX works | "Read ARCHITECTURE.md and the code. Explain how a song goes from an upload in the web app to the iPhone feed. Name the files for each step." |
| Give MX your own name | "Rebrand MX as Tidepool, with my logo in logo.png. Follow the rebrand skill in .claude/skills/rebrand. Show me each screen that changed." |
| Add a field everywhere | "Add a genre to each song. Add it to the database, the API, the artist web app, and the iPhone song screen. Run the tests, and show me the change on each screen." |
| Add a dashboard feature | "Add a page to the artist dashboard that lists each fan who bought a song, with the date and the price. Use the demo data to check it." |
| Plan your own deployment | "Read Before you launch in README.md, COSTS.md, and DECISIONS.md. Make a step-by-step plan to run MX on my own servers, with the accounts and the monthly cost for each part. Do not make any accounts." |
| Fix a failed setup | "yarn start failed. Run yarn doctor, read the error, and find the cause. Fix it if the fix is safe, and explain what you changed." |

Use these rules:

- Ask for one change at a time. Check each change before you ask for the next one.
- Ask the assistant to commit each change that works. Then you can go back to it if a later change fails.
- Keep your keys in `server/.env` and `ios/Configuration/Secrets.xcconfig`. Never put a real key in a file that git tracks.
- Read "Before you launch" before you put MX on the internet.

## Use your own providers

Each outside service has one file in `server/api/src/lib/`, and the services call that file directly. Sign-in and media encoding are different: they are separate network services, so the API only needs their URLs.

Put your settings in these files:

| Part | File | How |
|---|---|---|
| Server | `server/.env` | Copy only the lines that you need from `server/.env.example`. Do not copy the whole file: its empty values override the local values. |
| iPhone app | `ios/Configuration/Secrets.xcconfig` | Copy `Secrets.example.xcconfig` to this name. Then set your values. |
| SMS for sign-in | `identity/supabase/config.toml` | Set your values in the `[auth.sms.twilio]` section. Write the auth token as `"env(TWILIO_AUTH_TOKEN)"`, so that it stays out of git. |

### Required services

Docker and the Supabase CLI run these services on your computer. For a deployment, change the settings.

| Function | Local provider | Code | Settings | To use a different provider |
|---|---|---|---|---|
| Sign-in | Supabase Auth | `identity/`, `server/api/src/lib/identity.ts`, `identityUser.ts`, `server/web/src/lib/identity.ts` | `IDENTITY_URL`, `IDENTITY_PUBLISHABLE_KEY` | Any provider that signs ES256 tokens and publishes its keys (JWKS). `identityUser.ts` also reads two Supabase claims, `phone_verified` and `is_anonymous`. Map them. |
| SMS codes | Twilio, through Supabase Auth | `identity/supabase/config.toml` | `[auth.sms.twilio]` | Supabase Auth supports other SMS providers. Change the configuration, not the code. |
| Database | Postgres 16 | `server/api/db/schema.prisma` | `DATABASE_URL` | Any Postgres server. |
| Job queue | Redis 7 | `server/api/src/lib/jobs.ts` | `REDIS_URL` | Any Redis server. |
| File storage | MinIO | `server/api/src/lib/minio.ts`, `server/docker/minio/` | API: `MINIO_PUBLIC_HOST`, `MINIO_PRIVATE_ENDPOINT`, `MINIO_USER`, `MINIO_PASSWORD`, `S3_MEDIA_BUCKET_PUBLIC`, `S3_REGION`, `MEDIA_BASE_URL`. Buckets: `S3_UPLOAD_BUCKET_NAME`, `S3_MEDIA_BUCKET_PRIVATE` | Any S3-compatible store, for example AWS S3, Cloudflare R2, or Backblaze B2. Also send each new upload event to the API's `/filedrop` function. MinIO does this with a webhook. |
| Media encoding | `media-encoder/` | `server/api/src/lib/mediaEncoding.ts` | `MEDIA_ENCODING_SERVICE_URL`, `MEDIA_ENCODING_SERVICE_TOKEN`, `MEDIA_ENCODING_CALLBACK_URL`, `MEDIA_ENCODING_CALLBACK_SECRET` | Any service that follows the `/v1` contract in [`media-encoder/README.md`](media-encoder/README.md). |

### Optional services

Each optional service is off while its setting is empty. Start with all of them off. Then add the providers that you need, one at a time.

| Function | Provider in this snapshot | Code | Settings | When the setting is empty |
|---|---|---|---|---|
| Push and in-app notifications | Knock | `server/api/src/lib/knock.ts`, `knockFeed.ts`; the Knock SDK (`knock-swift`) in the iPhone app | Server: `KNOCK_API_KEY`, `KNOCK_APNS_CHANNEL_ID`. iPhone: `KNOCK_PUBLISHABLE_KEY`, `KNOCK_FEED_ID`, `KNOCK_FEED_USER_ID` | No push notifications and no What's New feed. |
| Web payments | Stripe | `server/api/src/lib/stripe.ts`, `functions/stripe-webhooks/` | Server: `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`. iPhone: `STRIPE_PUBLISHABLE_KEY` | Payment actions stop with the error "STRIPE_SECRET_KEY is not configured". |
| iPhone purchases | Apple StoreKit | `server/api/src/lib/appStore.ts` | The `APPSTORE_*` and `APPLE_*` settings in `server/.env.example` | Purchase checks fail, and a purchase grants nothing. |
| Email contact list | Resend | `server/api/src/lib/resendContact.ts` | `RESEND_API_KEY` | The artist sign-up does not add a contact. |
| Error reports | Sentry | `server/api/src/lib/sentry.ts` | Server: `SENTRY_DSN_API`, `SENTRY_DSN_WEB`. iPhone: `SENTRY_DSN` | Errors go to the terminal only. |
| Logs and analytics | PostHog | `server/api/src/lib/logger.ts` | Server: `POSTHOG_LOGS_TOKEN`. iPhone: `POSTHOG_PROJECT_TOKEN` | Logs go to the terminal only. |
| Install attribution | Singular | The iPhone app only | `SINGULAR_SDK_KEY`, `SINGULAR_SDK_SECRET` | Off. |
| Place search | Google Maps | `server/api/src/lib/location.ts` | `GOOGLE_MAPS_API_KEY` | Place search does not work. |

To change an optional provider, edit its file in `server/api/src/lib/`. Then change the places that import that file. The Knock and Stripe SDKs are also in the iPhone app, so change the app too.

## What it costs to run

The local setup is free. A public service has a monthly cost. This table is an estimate at list prices, with the providers that the closed service used:

| Size | Fans who use the app each month | Artists | Cost each month |
|---|---|---|---|
| One band | 250 | 1 | about $80 |
| Small scene | 1,000 | 25 | about $140 |
| City scene | 10,000 | 250 | about $1,100 |
| Large | 50,000 | 1,250 | about $5,100 |

At the larger sizes, media delivery and notifications are most of the cost. [Two changes](COSTS.md#spend-less) cut City scene to about $370 a month.

[`COSTS.md`](COSTS.md) has the full estimate: the cost of each provider, each assumption, the one-time fees, the fee on each sale, and how to spend less.

## Before you launch

The local setup is free. A public launch is not: read [What it costs to run](#what-it-costs-to-run) first. Then read these items before you plan a fork for real users.

| Item | What to know | What to do |
|---|---|---|
| Phone sign-in | Each sign-in code is a paid SMS. US carriers require a registration before you can send (A2P 10DLC or toll-free verification). The registration can take weeks. | Start the registration early. To use email sign-in instead, change the web app, the iPhone app, and `server/api/src/lib/identityUser.ts`, which requires a verified phone. |
| Apple accounts and IDs | A real iPhone build needs a paid Apple Developer account. The app uses an App Clip, a Share Extension, push, Apple Pay, and an app group. | Replace `app.majr.mx`, `group.app.majr.mx`, `merchant.app.majr.mx`, and `applinks:getmx.app` with your own IDs in `ios/project.yml`. Use a new name and icon (read [`TRADEMARKS.md`](TRADEMARKS.md)). The [rebrand skill](.claude/skills/rebrand/SKILL.md) makes these changes. |
| Service names and addresses | Some values still name the closed service. They do nothing useful in a fork. | Change the support email in `server/web/src/lib/product.ts` and `server/api/src/lib/product.ts`. Change the web domain `getmx.app` and the media host in `server/web/src/lib/env.ts`, the CORS list in `server/api/src/functions/graphql.ts`, and the iPhone links (read [`API.md`](API.md)). Change the App Store ID `1634121602` in `ios/iOS/Views/VersionCheck.swift` and `ios/SongPreviewClip/SongPreviewClipApp.swift`. Write your own Terms of Use in `server/web/public/markdown/tou.md`. |
| Sign-in settings | `identity/supabase/config.toml` is for the local Supabase CLI. It has a test phone number with a fixed code, and a high SMS limit. | Remove `[auth.sms.test_otp]`. Lower `sms_sent` in `[auth.rate_limit]`. Set the Twilio values with `env()`. Check each setting in your hosted project. |
| Payments | Web sales use Stripe, and iPhone sales use Apple StoreKit. Each one has its own fees and rules. The code records what each artist earns, but it has no payout step. | Plan how you pay artists, and how you handle tax forms, before the first sale. |
| Runtime age | Node.js 20 reached end of life in April 2026. RedwoodJS 6.6 and Prisma 5.7 are old major versions. | Plan an upgrade before you put the server on the internet. |
| Known security advisories | The dependencies have published advisories that this snapshot does not fix. Some are critical. Most come from the old framework versions. | Run `npm audit` in `media-encoder/`. For `server/`, turn on Dependabot alerts in your fork on GitHub: the `yarn npm audit` command of Yarn 3.6 no longer works. Fix or upgrade before a public launch. Read [`SECURITY.md`](SECURITY.md). |
| ffmpeg license | The encoder's Docker image includes an ffmpeg build under the GPL version 3. The MX source code does not include ffmpeg. | If you give the encoder image to other people, or push it to a public registry, follow the GPL. Read the license section in [`media-encoder/README.md`](media-encoder/README.md). |
| Redis license | The `redis:7` images get Redis 7.4 or later. These versions use the RSALv2 or SSPLv1 license, not an open source license. | Read the license before you offer MX as a hosted service. Valkey is a BSD-licensed replacement. |
| Hosting | This repository has no deployment files. A live service needs Postgres, Redis, S3-compatible storage, the encoder API and worker, the MX API, web app, and worker, and a sign-in service. | Choose a host for each part. Make new secrets for each deployment. Never use the values from `.env.defaults`, `yarn setup`, or the local Supabase keys on a public server. |
| Music rights | A public service that hosts music receives copyright claims. | Register a DMCA agent and set up a takedown process. Get legal advice before you launch. |

## License

All of MX uses the Apache License 2.0. The full text is in [`LICENSE`](LICENSE). Each folder has a copy of the same file, so a folder that you copy alone keeps its license.

Copyright (c) 2022-2026 Majr Technology Corporation

[`NOTICE`](NOTICE) lists the third-party material in this repository. Keep `LICENSE` and `NOTICE` in each copy that you share.

## Trademarks

The license does not give you the right to use the MX name or the MX icon. Read [`TRADEMARKS.md`](TRADEMARKS.md) before you publish a fork or a build. The [rebrand skill](.claude/skills/rebrand/SKILL.md) gives your fork its own name and icon.

## Contributors

Jamie Cannon, Jeremy Jones, Cory Nakabayashi, and Jacob Berger built MX.
