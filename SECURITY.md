# Security

MX is an archived snapshot. Nobody maintains this repository, and nobody reads or answers security reports.

- Do not send a security report to the original company. It closed, and nobody receives the reports.
- No security fixes will come from this repository.
- The MX service is closed. No live MX servers, accounts, or user data exist.

## Known state of this snapshot

- **Old dependencies.** The server uses RedwoodJS 6.6, Prisma 5.7, and Node.js 20. Node.js 20 reached end of life in April 2026. The dependencies have many published security advisories, some of them critical. Upgrade the framework and the dependencies before you put MX on the internet. To list the advisories, run `npm audit` in `media-encoder/`, and turn on Dependabot alerts for your fork on GitHub. The `yarn npm audit` command of Yarn 3.6 no longer works, because npm retired the address that it calls.
- **Local secrets.** `yarn setup`, `server/.env.defaults`, and the Supabase CLI make secrets for one computer only. Never use them on a server that other people can reach. Make new secrets for each deployment.
- **Encoder dependencies.** `npm audit` in `media-encoder/` reports 7 advisories, 2 of them critical. Upgrade them before you deploy the encoder.
- **Local-only encoder setting.** `CALLBACK_ALLOW_PRIVATE_NETWORK: 'true'` in `server/docker-compose.yml` turns off the encoder's SSRF check. Never set it on a shared deployment.
- **Test sign-in.** `identity/supabase/config.toml` lets the test phone number `+1 201 555 0123` sign in with the code `123456`. Remove that test number before you deploy.

## If you run a fork

You are responsible for the security of your fork and its users. Read "Before you launch" in [`README.md`](README.md) before you deploy. Give your users a way to report security problems to you.
