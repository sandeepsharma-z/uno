# UnoBash multiplayer

UnoBash is now a server-authoritative multiplayer card game, backed by MySQL.
The original downloaded static reference is still kept at the repository root;
the production application lives in the workspace packages below.

## Technology

- React 19 + TypeScript + Vite frontend (`apps/web`)
- Fastify 5 + TypeScript API (`apps/server`)
- Prisma 7 + MySQL persistence (`prisma`)
- Pure tested rules engine (`packages/game-engine`)
- Zod API contracts (`packages/contracts`)
- Secure opaque guest sessions, origin validation and rate limiting
- Database event ledger and Hostinger-compatible long polling

The complete architecture, rules and product notes are in
[`docs/UNO_FULLSTACK_MASTER_PLAN.md`](docs/UNO_FULLSTACK_MASTER_PLAN.md).
Deployment steps are in
[`docs/HOSTINGER_DEPLOYMENT.md`](docs/HOSTINGER_DEPLOYMENT.md).
For Vercel, use [`docs/VERCEL_DEPLOYMENT.md`](docs/VERCEL_DEPLOYMENT.md).

## Run locally on this machine

The repository includes an isolated MySQL starter for the installed WAMP MySQL
binary. It uses port `3307` and stores its files in the ignored
`.local-mysql-final` directory.

```powershell
Copy-Item .env.example .env # only when .env does not already exist
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local-mysql.ps1
npm.cmd install
npm.cmd run db:generate
npm.cmd run db:migrate:deploy
npm.cmd run build
node --env-file=.env apps/server/dist/server.js
```

Open `http://localhost:3000`. The Fastify server exposes the API and serves the
built React application from the same origin.

After `.env` is configured, the same migrate/build/start sequence is available
as `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local-app.ps1`.

The existing local `.env` is intentionally ignored. Never commit database or
session secrets.

## Quality checks

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
npm.cmd audit --omit=dev
```

`test:e2e` expects the application to be running at `http://localhost:3000` and
uses the installed Microsoft Edge browser. It verifies two isolated browser
players through create, join, ready, start, private hands and a real game action.

## Implemented game flow

- Create or join a private room with a six-character code.
- Lobby readiness, host-only settings/start, remove player, host transfer and leave.
- Server-side 108-card deck, dealing and private hand projections.
- Number cards, Skip, Reverse, Draw Two, Wild and Wild Draw Four.
- Wild Draw Four accept/challenge, UNO call/catch and opening-wild selection.
- Turn/version validation, duplicate-action protection and transactional writes.
- Refresh recovery, active-match recovery and database-backed event polling.
- Responsive desktop/mobile game UI with real player names and legal-card states.

## Current release boundary

The locally verified release supports complete Quick Match gameplay. The schema
and room settings reserve Championship and optional house-rule modes, but
score-to-target rounds, timers and every optional house-rule switch remain future
work and must not be advertised as production-complete. Production deployment is
also separate from local verification and requires a selected Hostinger plan,
domain and database credentials.

## Original static reference

The public frontend copied from
`https://welkinprodigital.com/final-uno-bash/` remains available as
`index.html`, `lobby.html`, `game.html` and `assets/`. It is only a reference/demo;
the real application is the React/Fastify implementation described above.
