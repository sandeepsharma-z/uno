# UnoBash Vercel deployment

Prepared: 15 December 2026

The repository includes a root `server.ts` entrypoint recognized by Vercel's
Fastify runtime. Vercel builds the React application and serves both the frontend
and Fastify API from one deployment.

## Before the first deployment

Create an externally reachable MySQL 8/MariaDB database. A local URL such as
`127.0.0.1:3307` only works on the developer machine and must never be copied to
Vercel.

Add these Production and Preview environment variables in Vercel:

```dotenv
NODE_ENV=production
APP_ORIGIN=https://YOUR-PRODUCTION-DOMAIN
DATABASE_URL=mysql://USER:URL_ENCODED_PASSWORD@PUBLIC_DATABASE_HOST:3306/DATABASE
SESSION_COOKIE_NAME=unobash_session
SESSION_TOKEN_PEPPER=GENERATE_AT_LEAST_32_RANDOM_CHARACTERS
CSRF_SECRET=GENERATE_A_DIFFERENT_32_CHARACTER_SECRET
ROOM_IDLE_EXPIRY_MINUTES=120
RECONNECT_GRACE_SECONDS=90
LOG_LEVEL=info
TRUST_PROXY=true
```

Do not set `PORT`; Vercel supplies it. `APP_ORIGIN` must exactly match the browser
origin. Use the production domain for Production. Preview deployments need their
own matching origin if state-changing API calls are tested there.

## Database migration

Run migrations once against the production database before opening the game:

```powershell
$env:DATABASE_URL="mysql://USER:PASSWORD@HOST:3306/DATABASE"
npm.cmd run db:migrate:deploy
```

Do this from a trusted machine or CI environment. Do not put credentials in the
repository or command history.

## Import in Vercel

1. Import the GitHub repository and keep the project root as `.`.
2. Vercel detects `server.ts` as Fastify. Do not select `apps/web` as the root.
3. Configure all environment variables before redeploying.
4. Deploy and verify `/health/live` and `/health/ready`.
5. Complete a real two-device flow: create, join, ready, start, play and refresh.

## Operational notes

- The app uses 20-second database-backed long polling, within the configured
  60-second function duration.
- Relational database connection limits still apply when functions scale. Use a
  database plan that supports remote connections and sufficient concurrency.
- A successful build or homepage response is not proof that multiplayer works;
  `/health/ready` must show a connected database and a real two-player match must
  pass.
