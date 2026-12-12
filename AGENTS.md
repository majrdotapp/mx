# Guide for AI coding assistants

This file is for Claude Code and other AI coding assistants. Read it before you change MX.

MX is a music marketplace: artists upload songs and media in a web app, and fans listen and buy in an iPhone app. This repository is an archived snapshot of the closed MX service. The person you help owns their copy. They may not be a programmer, so do the technical work for them, and explain each result in plain words.

## How to help

- Explain what you will change before you change it. Keep each change small.
- Run the commands yourself. Then tell the person what to open or what to click, with the full URL.
- After each change, check that it works (see "Check a change"). Do not say that a change works until you checked it.
- Before you change a design rule, read [`DECISIONS.md`](DECISIONS.md). It says why the rule exists. A reason with the label **Best guess** is a guess, not a fact.
- If a step needs an account, a key, or money (Stripe, Apple, Twilio, a host), stop and tell the person what it costs and why. [`COSTS.md`](COSTS.md) estimates the monthly cost of each provider. Do not create accounts for them.

## Map of the repository

| Folder | What it contains | More detail |
|---|---|---|
| `server/` | The GraphQL API, the artist web app, and the background worker. RedwoodJS 6, Node.js 20, Postgres, Prisma. | [`server/AGENTS.md`](server/AGENTS.md) |
| `ios/` | The iPhone app, its Share Extension, and its App Clip. Swift and SwiftUI. | [`ios/AGENTS.md`](ios/AGENTS.md) |
| `media-encoder/` | The service that converts uploads to streaming media. Node.js and ffmpeg. | [`media-encoder/README.md`](media-encoder/README.md) |
| `identity/` | The sign-in configuration (Supabase Auth). | `identity/supabase/config.toml` |

Every page, API endpoint, GraphQL operation, and local service is listed in [`API.md`](API.md).

## Start MX

Run these commands in `server/`:

```bash
yarn install
yarn start
```

Run `yarn start` in the background, because it does not stop. It does each step in "Get started" in [`README.md`](README.md), and it is safe to run again. The first run takes 5 to 20 minutes, because it downloads Docker images and builds MinIO. When it prints `MX is running`, tell the person to open http://localhost:3000 and sign in with `2015550123` and the code `123456`. They are then the demo artist "Harbor Lights", with demo songs, posts, and sales.

To start the iPhone app in a Simulator, follow "Build and test" in [`ios/AGENTS.md`](ios/AGENTS.md). It needs macOS, Xcode, and XcodeGen.

| Command in `server/` | What it does |
|---|---|
| `yarn doctor` | Checks the tools and the ports. Run it first when something fails. |
| `yarn stop` | Stops `yarn start` and all the services. The data stays. |
| `yarn reset --yes` | Deletes all local data. Ask the person before you run it. |
| `yarn test` | Runs the API and web tests. |

`yarn start` checks Node.js, Docker, and the ports 3000, 3001, 5432, 6379, 8080, 9000, 9001, 54321, and 54322 first. If it stops, it names the cause. If another program uses a port, tell the person which one. Do not stop programs that you did not start.

To stop MX, run `yarn stop` in `server/`. It also stops the web app, the API, and the worker that `yarn start` started.

## Where to make a change

| To change this | Edit here |
|---|---|
| A web page | `server/web/src/pages/` and `server/web/src/components/`. The routes are in `server/web/src/Routes.tsx`. |
| The dashboard sidebar and frame | `server/web/src/layouts/DashboardLayout/DashboardLayout.tsx` |
| Colors and fonts on the web | Tailwind classes in the components, and `server/web/config/tailwind.config.js` |
| What the API returns or accepts | The schema in `server/api/src/graphql/*.sdl.ts`, and the code in `server/api/src/services/` |
| A database table or field | `server/api/db/schema.prisma`. Then run `yarn rw prisma migrate dev --name <change>` in `server/`. |
| The demo data | `server/api/db/seed/demo.ts` (rows), `server/docker/minio/app/majr/demo/` (pictures and sounds; `server/scripts/demo-media.sh` makes all but the three artist photos), and `identity/supabase/seed.sql` (the demo sign-in) |
| The product name, logo, app icon, web addresses, or bundle identifiers | Follow the rebrand skill, [`.claude/skills/rebrand/SKILL.md`](.claude/skills/rebrand/SKILL.md). |
| Prices and fees | `server/api/src/services/songs/songs.ts` (`PAID_SONG_PRICE`) and `server/api/src/lib/fees.ts` |
| An outside service (payments, notifications, email) | Its one file in `server/api/src/lib/`. See "Use your own providers" in `README.md`. |
| An iPhone screen | `ios/iOS/Views/` and `ios/Packages/mx/Sources/`. Run `xcodegen` in `ios/` after you add or remove a file. |
| The media encoder | `media-encoder/src/`. Run `npm ci` and `npm test` in `media-encoder/` with Node.js 22.22 or later. |
| The iPhone app's server addresses | `ios/Configuration/Local.xcconfig` (local) and `ios/Configuration/Secrets.xcconfig` (your own) |

After you change a `*.sdl.ts` file, run `yarn rw g types` in `server/`.

## Skills

Some large tasks have step-by-step guides in `.claude/skills/`. Claude Code loads them by itself. If you are a different assistant, read the file when the task matches.

| Task | Skill |
|---|---|
| Rename MX, or change its logo, app icon, web addresses, or bundle identifiers | [`.claude/skills/rebrand/SKILL.md`](.claude/skills/rebrand/SKILL.md) |

## Check a change

- **Web page:** open the page at http://localhost:3000. The web app reloads by itself.
- **API:** call the operation in the GraphQL Playground at http://localhost:3001/graphql, or with `curl`. `API.md` shows how, with the sign-in headers.
- **Tests:** run the tests for the files that you changed, in `server/`:

  ```bash
  yarn rw test api --no-watch --forceExit <name>
  yarn rw test web --no-watch <name>
  ```

  The API tests need Postgres. They use `TEST_DATABASE_URL` from `server/.env.defaults`, which points at port 5432.

- **Before a commit:** run the four checks in [`server/AGENTS.md`](server/AGENTS.md). The two ratchets fail only when a change adds a lint error or a type error. 105 type errors are old, and they are not your fault.
- **iPhone app:** build the `iOS Local` scheme for an iPhone Simulator.

## Rules

- Never commit `server/.env`, `identity/supabase/signing_keys.json`, or `ios/Configuration/Secrets.xcconfig`. They hold secrets, and git ignores them.
- Never put a real key in `server/.env.defaults`, `server/.env.example`, or any file that git tracks. Real keys go in `server/.env` or `ios/Configuration/Secrets.xcconfig`.
- Keep the empty-key rule: an optional service is off when its key is empty. Check the key before each call to the service, and never throw at import time.
- Do not edit a database migration after it is applied. Make a new migration.
- Do not use the local secrets (`yarn setup`, `.env.defaults`, the local Supabase keys) on a public server.
- A fork that other people can see needs a new name and icon. Read [`TRADEMARKS.md`](TRADEMARKS.md).
- `.gitleaksignore` lists checked false positives by file and line number. If you move the line of a listed value, update its line number.

## Known limits

- The feed shows a song only after its release date is set. The demo data sets it. For a new song, the web app's **Release** switch does not set it. Use the SQL command in README Step 8, item 8, or the admin-only `publishSong` operation.
- The code records artist earnings, but it has no payout step.
- Node.js 20 reached end of life in April 2026. RedwoodJS 6.6 and Prisma 5.7 are old major versions.
- Read "Before you launch" in `README.md` before you help put MX on the internet.
