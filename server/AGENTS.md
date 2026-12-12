# Repository guidelines

`server/` is the RedwoodJS 6 monorepo behind MX: the GraphQL API, the artist web app, and the background worker. The iPhone app (`../ios`) is a thin client of the same GraphQL API. Business rules (auth, paywall and entitlements, payments) live in `api/src/services`, never in a client.

Setup steps are in the root `README.md`.

## Stack

| Part | Where |
|---|---|
| API | GraphQL, served from `api/src/functions/graphql` |
| Web app | `web/` (React, Vite, Tailwind) |
| Database | Postgres through Prisma. Schema in `api/db/schema.prisma`, migrations in `api/db/migrations/` |
| Sign-in | Supabase Auth (`../identity`) with phone codes. ES256 JWTs are verified in `api/src/lib/identity.ts` and decoded in `api/src/functions/identity/decoder.ts` |
| Payments | Stripe on the web (`api/src/services/checkouts`). StoreKit on iOS (`api/src/services/transactions`) |
| Media | S3-compatible storage (MinIO locally). A new upload calls `api/src/functions/filedrop`, which sends it to `../media-encoder` |
| Background work | BullMQ on Redis (`api/src/jobs`, started by `api/src/scripts/worker.ts`) |
| Optional services | Knock (notifications), Resend (contact sync), Sentry (errors), PostHog (logs). Each one is off when its key is empty |

## Project structure

- Redwood workspaces: `web/` and `api/`. The SDLs in `api/src/graphql` are the shared contract; generated types flow to both sides.
- `api/src`: `services` (business logic), `functions` (HTTP handlers), `jobs` (background queues), `graphql` (`*.sdl.ts`), `directives`, `scalars`, `lib`, `scripts`.
- `web/src`: `pages`, `layouts`, `components`, `contexts` and `hooks` (app state), routes in `Routes.tsx`, auth wiring in `auth.tsx`.
- `docker/`: the start scripts for the production image (`Dockerfile`) and the local MinIO image.

## Commands

- Install: `yarn install` (Node 20, Yarn 3.6.1 through `packageManager`).
- Local stack: `yarn setup` once (local secrets in `.env`), then `yarn docker` (Postgres, Redis, MinIO, the media encoder). Sign-in runs from `../identity` with the Supabase CLI. The root `README.md` has every step.
- Run the app and the worker: `yarn dev`. App only: `yarn rw dev`. Worker only: `yarn worker`.
- Database: `yarn rw prisma migrate deploy` applies the migrations. `yarn rw exec seed` loads the demo data from `api/db/seed/demo.ts`. It is safe to run again.
- Create a migration: `yarn rw prisma migrate dev --name <change>`. Do not edit a migration after it is applied.
- Build: `yarn rw build` (output in `web/dist` and `api/dist`).

## Checks

Run these four checks before you commit. No CI runs them for you.

```bash
yarn rw test api --no-watch --forceExit     # needs Postgres on 5432
yarn rw test web --no-watch
node .github/scripts/lint-ratchet.mjs
yarn rw g types && node .github/scripts/typecheck-ratchet.mjs
```

The api side does not compile cleanly: it has 105 old TypeScript errors. The two ratchets record today's lint and type errors in a baseline file. A ratchet fails only when a change adds an error. Errors can go away freely.

- The ratchets count errors by `file|code|message`, not by line number. So a moved line is not a new error, but the same mistake made twice in one file is.
- After you fix old errors, run the ratchet with `--update` and commit the baseline, so that the errors cannot come back. `--update` refuses a baseline that accepts a new error. Use `--update --force` only for an error you cannot avoid, such as one from a dependency upgrade.

## Coding style

- Prettier: 2-space indent, single quotes, no semicolons, `es5` trailing commas, parentheses around every arrow-function argument, Tailwind class sorting.
- ESLint extends the Redwood defaults. Keep TypeScript strict.
- PascalCase for React components and their files. camelCase for functions and variables. `*.sdl.ts` for GraphQL SDL files.
- Keep components small. Put data fetching and business rules in services and hooks, so that tests can cover them.

## Tests

- Jest through Redwood. Put each test next to its code as `<name>.test.ts(x)`, or in `__tests__/`.
- Cover service logic, important forms, and route loaders.
