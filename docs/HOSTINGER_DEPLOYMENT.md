# UnoBash Hostinger deployment runbook

Prepared: 14 December 2026  
Application: React + Fastify + Prisma + MySQL

## 1. Hosting profile

Use a Hostinger VPS for the most predictable multiplayer runtime. The current
application deliberately uses database-backed long polling rather than inbound
WebSockets, so it can also fit a compatible managed Node.js plan. Confirm the
actual plan supports Node.js 22 before changing any production target.

Do not upload to an existing live document root until its domain, current files,
database and rollback backup have been confirmed.

## 2. Production requirements

- Node.js 22 LTS
- MySQL 8 or compatible Hostinger MySQL
- HTTPS domain/subdomain
- A dedicated database and least-privilege database user
- Persistent Node process (Hostinger application runner or PM2 on VPS)
- Environment variables listed below

## 3. Build and start

```bash
npm ci
npm run db:generate
npm run build
npm run db:migrate:deploy
node --env-file=.env apps/server/dist/server.js
```

On a VPS, run the last command through PM2/systemd and reverse proxy HTTPS to
the configured `PORT`. The built web app is served by Fastify, so only one Node
service and one public origin are required.

## 4. Production environment

```dotenv
NODE_ENV=production
PORT=3000
APP_ORIGIN=https://play.example.com
DATABASE_URL=mysql://DB_USER:URL_ENCODED_PASSWORD@127.0.0.1:3306/DB_NAME
SESSION_COOKIE_NAME=unobash_session
SESSION_TOKEN_PEPPER=GENERATE_AT_LEAST_32_RANDOM_CHARACTERS
CSRF_SECRET=GENERATE_A_DIFFERENT_32_CHARACTER_SECRET
REALTIME_TRANSPORT=long-poll
LONG_POLL_TIMEOUT_MS=25000
ROOM_IDLE_EXPIRY_MINUTES=120
RECONNECT_GRACE_SECONDS=90
LOG_LEVEL=info
TRUST_PROXY=true
```

Generate independent random values for both secrets. URL-encode reserved
characters in the MySQL password. Never put `.env` inside the public web root or
commit it to source control.

## 5. Safe release procedure

1. Confirm the exact Hostinger plan, domain, document root and database target.
2. Back up the existing website and database if the target already contains data.
3. Deploy to a staging subdomain first.
4. Install dependencies, build, and run `npm run db:migrate:deploy`.
5. Verify `/health/live` and `/health/ready` over HTTPS.
6. Run a real two-device flow: create, join, ready, start, play, refresh/reconnect.
7. Inspect application logs and confirm database rows/events are being written.
8. Promote the tested release and retain the previous build for rollback.

## 6. Smoke checks

```bash
curl -fsS https://play.example.com/health/live
curl -fsS https://play.example.com/health/ready
```

Expected liveness status is `ok`; readiness must report the database as ready.
HTTP success alone is not release acceptance—the independent-player browser flow
must also pass.

## 7. Rollback

- Keep the previous application directory/release available.
- Switch the process/document-root symlink back to the previous release.
- Restart the Node process and recheck both health endpoints.
- Prisma migrations should be forward-compatible. Do not manually drop or alter
  production tables during rollback without a reviewed database recovery plan.

## 8. Pre-launch product checks

- Replace or license UNO name, logo, card artwork and sound assets for commercial use.
- Add final privacy/terms pages and retention policy.
- Decide whether launch is Quick Match only or includes Championship scoring.
- Load-test expected concurrency on the selected Hostinger plan.
- Configure uptime monitoring, log rotation and scheduled database backups.
