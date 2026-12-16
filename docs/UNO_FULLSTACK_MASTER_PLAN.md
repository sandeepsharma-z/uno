# UnoBash Full-Stack Master Plan

Status: production-deployed Quick Match release
Prepared: 14 December 2026  
Target: production-ready online card game with MySQL and Hostinger deployment  
Current implementation: React/Fastify/Prisma/MySQL application plus preserved static reference

---

## Implementation Progress

Started on 14 December 2026.

- [x] npm/TypeScript workspace foundation.
- [x] Shared Zod request contracts and API error contract.
- [x] Pure server-authoritative game-engine package.
- [x] Classic 108-card deck and Fisher-Yates shuffle.
- [x] Core turns, draw/play, Skip, Reverse, Draw Two and Wild behavior.
- [x] Wild Draw Four accept/challenge outcomes.
- [x] UNO call/catch behavior and private player projections.
- [x] Initial 16-rule automated test suite.
- [x] Prisma 7 MySQL schema and generated client.
- [x] Fastify server, liveness/readiness routes and structured errors.
- [x] Opaque guest-session and secure-cookie foundation.
- [x] Transactional room create/join/read API foundation.
- [x] Dependency audit currently reports zero known vulnerabilities.
- [x] Apply initial migration to an isolated local MySQL service.
- [x] Add lobby ready/settings/start and player lifecycle endpoints.
- [x] Persist and expose Quick Match actions/events with idempotency and versions.
- [x] Build the responsive React frontend and connect it to the APIs.
- [x] Run a two-browser local end-to-end Quick Match verification.
- [x] Add production setup and Hostinger release documentation.
- [x] Deploy the frontend/API to Vercel and connect the production Hostinger MySQL database.
- [x] Verify production create, join, ready, start, private hands and a real game action with two browsers.
- [x] Add manual UNO declaration/catch behavior and host-controlled real match restart.
- [x] Add score-to-target Championship rounds and rematch lifecycle.
- [x] Implement stacking, Seven-Zero, Jump-In and server-authoritative turn timers.
- [x] Add reconnect presence detection while preserving session-based match recovery.
- [x] Add event-driven game audio, turn cues, power-card effects, UNO/catch alerts, card-flight motion and winner celebration.
- [ ] Run real multi-device Hostinger staging and production verification.

Local MySQL migration, API integration and independent-browser E2E verification
now pass. This is not evidence of a production deployment; Hostinger staging
still requires the user's selected plan, domain and credentials.

---

## 1. Purpose

UnoBash will become a real multiplayer, server-authoritative card game rather
than a browser-only demo. The existing visual identity will be retained and
refined into a bespoke desktop and mobile experience. Players must be able to
create a private room, invite friends, join from another device, play a complete
rules-valid match, disconnect and reconnect safely, and receive the same game
state on every device.

The production system must:

- run with a MySQL database;
- deploy on Hostinger without hardcoded credentials;
- keep every hand private from other players;
- reject invalid, duplicate, late, or out-of-turn actions on the server;
- recover from refreshes and temporary connection loss;
- support the official classic rules by default;
- expose optional house rules as explicit room settings;
- feel polished and intentional on desktop and mobile;
- be testable locally without production access.

## 2. Current Repository Audit

### Existing pages

| File | Current purpose | Production treatment |
| --- | --- | --- |
| `index.html` | Create/join form | Rebuild as the home and room-entry experience |
| `lobby.html` | Static lobby preview | Connect to real room/player state |
| `game.html` | Static game board | Connect to the server-authoritative match engine |
| `assets/css/style.css` | Existing visual system | Split into tokens, layouts, components and motion |
| `assets/js/script.js` | Landing/lobby interactions | Replace with typed UI state and API calls |
| `assets/js/game.js` | Local `staticGameState` demo | Replace with server snapshots and game events |

### Existing strengths to preserve

- Strong blue play-room identity and recognizable UnoBash branding.
- Clear create/join flow.
- Useful room code, player list, card table and activity log concepts.
- Existing card, sound, UNO, draw and winner UI patterns.
- Desktop composition already provides a useful visual direction.

### Existing gaps to solve

- No backend, database, API, account/session or real room synchronization.
- Deck, hands, turns and opponents are currently hardcoded in the browser.
- A player can inspect or mutate all demo state from developer tools.
- Create/join choices are not carried safely into the next screen.
- No validation of room capacity, duplicate names, host permissions or turns.
- No reconnect, idempotency, concurrency protection or authoritative clock.
- No complete round scoring or score-to-500 match lifecycle.
- Current narrow mobile viewport clips content horizontally in key screens.
- No automated rule, API, multi-browser or accessibility test suite.

## 3. Product Scope

### Version 1: production MVP

- Guest play without mandatory registration.
- Private rooms with a six-character human-readable room code.
- Shareable room URL and copy button.
- 2 to 10 players; room owner sets the limit.
- Room owner can start, remove a player and transfer host ownership.
- Ready status for non-host players.
- Classic 108-card deck and official default rules.
- Quick match mode: first player to empty their hand wins.
- Championship mode: rounds continue until a player reaches the score target.
- Draw, play, skip, reverse, draw two, wild and wild draw four.
- Wild color selection and wild draw four challenge.
- UNO declaration and catch window.
- Turn timer as an optional room setting.
- Reconnect after refresh or temporary network loss.
- Game activity timeline containing public-safe actions only.
- Responsive desktop, tablet and mobile layouts.
- Sound/music controls saved per device.
- Hostinger-compatible production configuration.

### Version 1.1

- Optional registration and persistent player profiles.
- Match history and personal statistics.
- Public room browser with privacy controls.
- Spectator mode.
- Rematch voting.
- Emoji reactions and moderated preset chat.
- Installable PWA behavior.
- Bot replacement for disconnected players.

### Later expansion

- Ranked matchmaking and seasons.
- Friends and private invitations.
- Tournaments.
- Cosmetics and alternate table/card themes.
- Horizontal scaling with shared pub/sub infrastructure.
- Native mobile wrapper only if product usage justifies it.

### Explicitly outside MVP

- Real-money play, wagering or cash prizes.
- Open unmoderated chat.
- Client-authoritative cards, turns or timers.
- Microservices, Redis and background worker infrastructure before scale needs it.

## 4. Game Modes and Room Settings

### Required modes

1. **Quick Match**
   - One round.
   - First player with zero cards wins.
   - No accumulated score is required to finish the match.

2. **Classic Championship**
   - Multiple rounds.
   - Round winner receives the value of opponents' remaining cards.
   - Default target is 500 points; room owner may select an allowed target.

### Room settings

| Setting | Default | Allowed MVP values |
| --- | --- | --- |
| Player limit | 4 | 2-10 |
| Starting hand | 7 | 5, 7, 10; 7 marked official |
| Game mode | Quick Match | Quick Match, Championship |
| Score target | 500 | 200, 300, 500 |
| Turn timer | Off | Off, 15, 30, 45, 60 seconds |
| Room privacy | Private | Private, public in v1.1 |
| Stacking | Off | Off, same-type stacking |
| Seven-Zero | Off | Off, on |
| Jump-In | Off | Off, on in v1.1 |
| Force play | Off | Off; player may draw instead |
| Draw-until-playable | Off | Optional house rule only |

The settings snapshot is frozen when a match starts. A host may change settings
only while the room is waiting. Every non-standard option must be visibly
labelled as a house rule.

## 5. Classic Game Rules

The default engine will model the classic 108-card deck:

- Four colors: red, yellow, green and blue.
- Per color: one zero; two copies each of 1-9.
- Per color: two Skip, two Reverse and two Draw Two cards.
- Four Wild cards.
- Four Wild Draw Four cards.

### Round setup

1. The server creates and cryptographically shuffles the deck.
2. The server deals the configured starting hand; official mode uses seven.
3. Remaining cards become the draw pile.
4. The server reveals a valid opening discard.
5. Opening action cards apply their defined behavior.
6. The player after the dealer starts unless the opening card changes that.

### Valid play

A card is playable when at least one condition is true:

- its color matches the active color;
- its number matches the top discard number;
- its action symbol matches the top discard action;
- it is a normal Wild;
- it is a legally playable Wild Draw Four.

A player may decline a playable card and draw. After drawing, only the newly
drawn card may be played during that turn. If it is not played, the turn ends.

### Action cards

- **Skip:** the next active player loses their turn.
- **Reverse:** direction switches. In a two-player match it acts like a skip,
  returning play to the player who used it.
- **Draw Two:** next player draws two and loses the turn unless an enabled house
  rule allows a valid stack response.
- **Wild:** player selects the next active color.
- **Wild Draw Four:** player selects color; the next player draws four and loses
  the turn. It is legal only when the player has no card matching the current
  active color.

### Wild Draw Four challenge

- The affected player gets a time-limited Challenge or Accept decision.
- The server records whether the previous player had a current-color match at
  the instant the card was played; no hand is exposed to other clients.
- Successful challenge: the Wild Draw Four player draws four.
- Failed challenge: challenger draws six.
- Accept: affected player draws four.
- The chosen color remains active after resolution.

### Calling UNO

- A player may call UNO as part of playing their second-to-last card.
- If they reach one card without calling UNO, a catch window opens.
- Another active player may catch them before the next player's valid action
  begins.
- A valid catch adds two penalty cards.
- Duplicate or late catch attempts are rejected idempotently.

### Round and match ending

- The round ends when an active player has no cards.
- If their last card is Draw Two or Wild Draw Four, its penalty resolves and
  those cards count toward scoring.
- When the draw pile is exhausted, retain the top discard, shuffle the remaining
  discard cards and create a new draw pile.
- Number cards score face value.
- Skip, Reverse and Draw Two score 20 each.
- Wild and Wild Draw Four score 50 each.
- Quick Match ends immediately after its first round.
- Championship continues until a player reaches the configured target.

### Opening discard edge cases

- Draw Two applies to the first player.
- Skip skips the first player.
- Reverse changes direction and dealer becomes the first player.
- Wild asks the first player to choose a starting color.
- Wild Draw Four is returned to the deck and another opening card is drawn.

### Player departure

- In lobby: remove the seat immediately.
- During match: mark disconnected and retain the seat for the reconnect grace
  period.
- On grace-period expiry: apply the configured timeout policy (auto-draw/pass,
  bot takeover in a later version, or forfeit).
- If the host leaves, transfer host to the longest-present active player.
- If only one active player remains, end the match as an abandonment/forfeit.

## 6. Server-Authoritative Game Engine

The browser sends intent, never final state. For example, a client sends
`PLAY_CARD(cardInstanceId, selectedColor, expectedVersion)`; it never sends a
new hand, next player or winner.

Every action follows this sequence:

1. Authenticate the player session and room membership.
2. Begin a MySQL transaction.
3. Lock the active round/match row using `SELECT ... FOR UPDATE`.
4. Reject duplicate `idempotency_key` values by returning the first result.
5. Compare the client's `expected_version` with the server state version.
6. Validate room status, membership, turn, card ownership and rule legality.
7. Apply the action through a pure deterministic rule function.
8. Persist card locations, player values and match state.
9. Increment `state_version`.
10. Insert a public-safe event in the same transaction.
11. Commit.
12. Publish the event to connected/long-polling clients.

### Non-negotiable privacy rule

Each player receives a personalized state projection:

- own hand: complete card identities;
- opponent hands: card count only;
- draw pile: count only;
- discard: visible history allowed by product settings;
- hidden legality proof for Wild Draw Four: server only;
- internal deck order and session tokens: never serialized to clients.

### Determinism and testability

- Rule engine is a pure TypeScript package with no HTTP or database dependency.
- Shuffle accepts an injectable random source for repeatable tests.
- Production shuffle uses Node's cryptographic random generator and Fisher-Yates.
- Every game-changing input and resulting public event is auditable.
- Snapshot plus ordered events can reconstruct and diagnose a match.

## 7. Recommended Technology Stack

### Frontend

- React with TypeScript and Vite.
- TanStack Query for request caching and server-state refresh.
- Zustand or a small reducer store for transient game UI state.
- Framer Motion only for purposeful card/table transitions.
- CSS Modules plus global design tokens; keep current artwork where licensed.
- Zod schemas shared with the API for runtime validation.
- Howler.js or native Web Audio for controlled sound playback.
- Playwright for multi-browser end-to-end tests.

### Backend

- Node.js 22 LTS target.
- Fastify with TypeScript for HTTP APIs and static frontend serving.
- Prisma ORM with MySQL migrations.
- Zod for request/event contracts.
- Pino structured logs with request and room correlation IDs.
- Opaque guest sessions stored as SHA-256 token hashes.
- Socket.IO/WebSocket adapter for the VPS profile.
- Resumable long-poll event endpoint for managed Hostinger Web/Cloud.
- Vitest for rule-engine and service tests.

### Database

- MySQL 8-compatible schema using InnoDB, `utf8mb4` and UTC timestamps.
- No secrets or full session tokens stored in plaintext.
- JSON used only for stable settings, event payloads and snapshots; important
  relations remain normalized and indexed.

### Repository structure

```text
uno/
├─ apps/
│  ├─ web/                    # React/Vite frontend
│  │  ├─ src/components/
│  │  ├─ src/features/home/
│  │  ├─ src/features/lobby/
│  │  ├─ src/features/game/
│  │  ├─ src/lib/api/
│  │  ├─ src/styles/
│  │  └─ src/assets/
│  └─ server/                 # Fastify application
│     ├─ src/modules/auth/
│     ├─ src/modules/rooms/
│     ├─ src/modules/game/
│     ├─ src/modules/events/
│     ├─ src/modules/admin/
│     └─ src/server.ts
├─ packages/
│  ├─ game-engine/            # Pure rules and state transitions
│  ├─ contracts/              # Shared Zod schemas and TypeScript types
│  └─ ui/                     # Reusable UI primitives/design tokens
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/
│  └─ seed.ts
├─ tests/
│  ├─ integration/
│  ├─ e2e/
│  └─ load/
├─ docs/
├─ public/
├─ .env.example
├─ package.json
└─ README.md
```

The production build will be one deployable Node.js app: Fastify serves the
compiled frontend, API and event transport from the same origin. This avoids
CORS complexity and fits Hostinger deployment better than separate apps.

## 8. Hostinger Deployment Profiles

### Profile A: Hostinger Web/Cloud managed Node.js

Use when the current plan is Web or Cloud hosting.

- Deploy the single Fastify application through Git or archive upload.
- Use MySQL on the same hosting account.
- Configure database host as `127.0.0.1`, not `localhost`.
- Use REST actions plus resumable long polling for game events.
- Long poll returns immediately when events exist; otherwise waits at most 25
  seconds, well below the 120-second request timeout.
- Client immediately opens the next poll and sends its last event ID.
- Run cleanup and expiry work through Hostinger cron endpoints/commands.
- Capacity-test the specific hosting plan before public launch.

Limit: managed Web/Cloud hosting does not accept inbound WebSockets and does not
support always-running background workers. It is suitable for a modest initial
release, but concurrent long polls consume entry-process capacity.

### Profile B: Hostinger VPS (recommended for next-level real-time play)

- Ubuntu LTS VPS.
- Node.js 22, Nginx reverse proxy and process supervision.
- Socket.IO/WebSocket connections with HTTP fallback.
- MySQL on the VPS or a secured managed database.
- TLS, firewall, automated backups and log rotation.
- Optional Redis adapter only when multiple Node instances are introduced.
- Blue/green or versioned releases with a rollback target.

### Transport abstraction

Both profiles use the same event envelope:

```json
{
  "eventId": 1842,
  "roomId": "room_uuid",
  "stateVersion": 37,
  "type": "CARD_PLAYED",
  "occurredAt": "2026-12-14T12:00:00.000Z",
  "payload": {}
}
```

The web app must not care whether an event arrived by WebSocket or long poll.
Changing the transport must not change game rules or API contracts.

## 9. MySQL Data Model

All primary keys should be UUID/ULID-compatible strings or binary UUIDs chosen
consistently during implementation. The first implementation can use UUID
strings for clarity, then optimize storage only if measurements justify it.

### `users`

Optional registered identities.

- `id`
- `display_name`
- `email_normalized` nullable, unique
- `password_hash` nullable
- `avatar_key` nullable
- `status`
- `created_at`, `updated_at`, `last_seen_at`

### `sessions`

Guest and registered browser sessions.

- `id`
- `user_id` nullable
- `token_hash` unique
- `csrf_secret_hash`
- `device_label` nullable
- `ip_hash` nullable
- `user_agent_hash` nullable
- `expires_at`, `revoked_at`, `created_at`, `last_seen_at`

Indexes: `token_hash`, `user_id`, `expires_at`.

### `rooms`

- `id`
- `code` unique, case-insensitive normalized value
- `name`
- `status`: `WAITING`, `PLAYING`, `FINISHED`, `ABANDONED`
- `visibility`: `PRIVATE`, `PUBLIC`
- `host_room_player_id` nullable until first player insert completes
- `max_players`
- `starting_hand_size`
- `game_mode`
- `score_target` nullable
- `turn_timeout_seconds` nullable
- `rules_json`
- `settings_version`
- `created_at`, `started_at`, `finished_at`, `expires_at`

Indexes: unique `code`; composite `(status, expires_at)`.

### `room_players`

- `id`
- `room_id`
- `session_id`
- `user_id` nullable
- `display_name`
- `seat_index`
- `role`: `PLAYER`, `SPECTATOR`
- `status`: `JOINED`, `READY`, `PLAYING`, `DISCONNECTED`, `LEFT`, `KICKED`
- `is_host`
- `score`
- `connection_version`
- `joined_at`, `last_seen_at`, `disconnected_at`, `left_at`

Constraints: unique `(room_id, seat_index)` and one active membership per
session/room. Name uniqueness should be normalized within each active room.

### `matches`

- `id`
- `room_id`
- `status`: `ACTIVE`, `FINISHED`, `ABANDONED`
- `mode`
- `rules_snapshot_json`
- `current_round_number`
- `winner_room_player_id` nullable
- `state_version` unsigned bigint
- `created_at`, `started_at`, `finished_at`

Index: `(room_id, status)`.

### `rounds`

- `id`
- `match_id`
- `round_number`
- `status`: `ACTIVE`, `FINISHED`
- `dealer_room_player_id`
- `current_room_player_id`
- `direction`: `1` or `-1`
- `active_color`
- `top_card_instance_id`
- `phase`: `AWAITING_PLAY`, `AWAITING_COLOR`, `AWAITING_CHALLENGE`, `FINISHED`
- `pending_action_json` nullable
- `turn_started_at`, `turn_deadline_at` nullable
- `winner_room_player_id` nullable
- `state_version`
- `snapshot_json`
- `created_at`, `finished_at`

Constraint: unique `(match_id, round_number)`.

### `round_cards`

One row per physical card instance in a round.

- `id`
- `round_id`
- `deck_key`: stable identity such as `RED_7_A`
- `color`: nullable for wilds
- `kind`: `NUMBER`, `SKIP`, `REVERSE`, `DRAW_TWO`, `WILD`, `WILD_DRAW_FOUR`
- `number_value` nullable
- `zone`: `DRAW`, `HAND`, `DISCARD`
- `owner_room_player_id` nullable
- `position_index`
- `created_at`, `updated_at`

Indexes: `(round_id, zone, position_index)` and
`(round_id, owner_room_player_id, zone)`.

### `turn_actions`

Immutable accepted/rejected action ledger.

- `id`
- `match_id`, `round_id`, `room_player_id`
- `idempotency_key`
- `action_type`
- `request_payload_json` with secrets removed
- `result_status`: `ACCEPTED`, `REJECTED`
- `result_code`
- `state_version_before`, `state_version_after`
- `created_at`

Constraint: unique `(room_player_id, idempotency_key)`.

### `game_events`

Ordered resumable public event stream.

- `id` auto-increment bigint used as event cursor
- `room_id`, `match_id`, `round_id` nullable
- `state_version`
- `event_type`
- `public_payload_json`
- `actor_room_player_id` nullable
- `created_at`

Index: `(room_id, id)`.

### `round_scores`

- `id`
- `round_id`
- `room_player_id`
- `cards_remaining`
- `hand_points`
- `round_points_awarded`
- `total_score_after`

Constraint: unique `(round_id, room_player_id)`.

### `moderation_actions` (v1.1-ready)

- `id`, `room_id`, `actor_user_id`, `target_user_id`
- `action_type`, `reason`, `metadata_json`, `created_at`

### Retention

- Waiting rooms expire after inactivity.
- Abandoned guest rooms and detailed card state can be purged after a configured
  retention period.
- Aggregate match history may remain when users consent and policy allows.
- Expired sessions and old event payloads are deleted by cron in bounded batches.

## 10. HTTP API Contract

Base path: `/api/v1`

### Session

- `POST /session/guest` - create/refresh opaque guest session.
- `GET /session` - return current safe identity.
- `DELETE /session` - revoke session and clear cookie.

### Rooms

- `POST /rooms` - create room and host membership.
- `POST /rooms/join` - join by code.
- `GET /rooms/:code` - personalized lobby snapshot.
- `PATCH /rooms/:roomId/settings` - host-only while waiting.
- `POST /rooms/:roomId/ready` - toggle ready.
- `POST /rooms/:roomId/players/:playerId/remove` - host-only.
- `POST /rooms/:roomId/transfer-host` - host-only.
- `POST /rooms/:roomId/start` - validate capacity/readiness and start.
- `POST /rooms/:roomId/leave` - leave or mark match departure.

### Game

- `GET /matches/:matchId/state` - personalized full recovery snapshot.
- `POST /matches/:matchId/actions/play-card`
- `POST /matches/:matchId/actions/draw-card`
- `POST /matches/:matchId/actions/end-turn`
- `POST /matches/:matchId/actions/choose-color`
- `POST /matches/:matchId/actions/call-uno`
- `POST /matches/:matchId/actions/catch-uno`
- `POST /matches/:matchId/actions/challenge-wild-four`
- `POST /matches/:matchId/actions/accept-wild-four`
- `POST /matches/:matchId/actions/rematch-vote`

Every mutation includes:

```json
{
  "idempotencyKey": "client-generated-uuid",
  "expectedVersion": 37,
  "payload": {}
}
```

### Events

- `GET /rooms/:roomId/events?after=<eventId>&timeout=25`
  - authenticated personalized long poll;
  - returns ordered events or an empty heartbeat response;
  - never returns private opponent card data.
- VPS profile additionally exposes `/realtime` using the same event types.

### Standard error shape

```json
{
  "error": {
    "code": "OUT_OF_TURN",
    "message": "It is not your turn.",
    "requestId": "req_uuid",
    "currentVersion": 38,
    "recoverable": true
  }
}
```

Expected codes include `ROOM_NOT_FOUND`, `ROOM_FULL`, `ROOM_STARTED`,
`NAME_TAKEN`, `NOT_HOST`, `NOT_READY`, `OUT_OF_TURN`, `CARD_NOT_OWNED`,
`CARD_NOT_PLAYABLE`, `WILD_FOUR_ILLEGAL`, `STATE_VERSION_CONFLICT`,
`ACTION_ALREADY_RESOLVED`, `SESSION_EXPIRED` and `RATE_LIMITED`.

## 11. Realtime, Reconnect and Consistency

### Client synchronization

- Client stores only session continuity and last event cursor locally.
- On page load, fetch a personalized full snapshot.
- Subscribe/poll from the snapshot's `lastEventId`.
- Apply an event only if it advances the expected state version.
- On a version gap, discard derived local state and refetch snapshot.
- Pending buttons become disabled after submit until success or safe retry.
- Safe retry reuses the same idempotency key.

### Reconnect

- Session cookie identifies the browser; a room resume token binds membership.
- Refresh restores the same seat and private hand.
- Server updates `last_seen_at` on authenticated traffic.
- UI shows `Reconnecting`, then `Back in game` without a full-page error.
- Opponents see offline status only after a short debounce.
- Reconnect grace period is configurable, initially 90 seconds.

### Turn deadlines

Hostinger managed plans cannot rely on an endless in-process timer. Deadlines are
stored in MySQL. Each action, state read, poll and cron tick checks for an expired
deadline and atomically applies the timeout action. The first request that locks
the row resolves it; subsequent requests observe the new version.

## 12. Frontend UX and Visual Direction

The result should feel like a designed game product, not a generic generated
dashboard. Existing branding is the foundation, not the finishing line.

### Design system

- Central tokens for color, spacing, radius, shadows, typography and motion.
- Strong UnoBash blue environment with restrained yellow/red/green accents.
- Consistent 8-point spacing rhythm and touch targets of at least 44px.
- One display typeface for headings and a highly legible UI typeface.
- Custom card component with value, symbol and color cues.
- Color is never the only way to understand card type or state.
- Motion durations and easing are standardized.
- Reduced-motion mode removes non-essential movement.

### Home/create/join screen

- Keep cinematic card artwork while protecting form readability.
- Create and Join are true tabs with preserved form state.
- Inline validation instead of generic alerts.
- Name, room name, player cap, starting cards, mode and rules summary.
- Join supports pasted room code or share URL.
- Submit button shows deterministic loading and error states.
- Mobile layout contains no horizontal clipping.

### Lobby

- Room code and copy/share/QR actions above the fold.
- Player slots show avatar, host, ready and connection status.
- Host controls use confirmation and undo where appropriate.
- Settings drawer clearly separates classic and house rules.
- Start button explains why it is disabled.
- Enter/leave animations are subtle and do not reorder seats unexpectedly.
- Invite link works with Web Share API and clipboard fallback.

### Game table

- Current turn remains unmistakable at every viewport.
- Own hand is the primary interactive zone; opponents show card count only.
- Valid cards receive a quiet playable treatment; invalid cards remain readable.
- Playing a card has optimistic motion only after server acceptance or a
  reversible pending state.
- Wild color picker is thumb-friendly and keyboard accessible.
- Draw-pile count, active color, direction and penalty are always visible.
- UNO button becomes prominent only when contextually useful.
- Activity log condenses on mobile into a bottom sheet.
- Mobile hand supports horizontal fan/scroll and optional compact grid.
- Long hands remain usable without shrinking card labels below legibility.

### Feedback states

- Connection quality: connected, reconnecting, offline.
- Action: waiting for server, accepted, rejected with reason.
- Turn: your turn, opponent turn, timer warning.
- Room: player joined/left/ready, host changed.
- Rule moments: skip, reverse, penalty, wild choice, challenge, UNO catch.
- End state: round results, point breakdown and match winner.

### Accessibility

- Semantic buttons/forms/dialogs and managed focus.
- Full keyboard support for lobby and card selection.
- Screen-reader announcements for turn changes and important events.
- Visible focus styles.
- WCAG AA contrast target for text and interactive controls.
- Reduced motion and sound-independent feedback.
- Card type indicated by text/symbol in addition to color.

## 13. Security and Abuse Controls

- HTTPS only in production.
- Secure, HttpOnly, SameSite cookies.
- Origin validation and CSRF protection on state-changing requests.
- Room/session tokens are random, high entropy and hashed at rest.
- Room codes are identifiers, not authorization secrets.
- Rate limits for session, create, join, action, copy/share and reconnect routes.
- Display names and room names are length-limited, normalized and escaped.
- Zod validates every external payload.
- Prisma parameterization prevents raw string SQL injection.
- No database credentials or API secrets in frontend bundles or Git.
- CORS disabled by default because frontend and API share an origin.
- Server never trusts client time, hand contents, score or playable-card list.
- Request body size limits and structured security logs.
- Admin endpoints require separate authorization and are never linked by room code.
- Dependency audit in CI and Hostinger vulnerability monitoring.
- Backups are tested through restore drills, not assumed valid.

## 14. Environment Configuration

`.env.example` will contain names and safe placeholders only:

```dotenv
NODE_ENV=development
PORT=3000
APP_ORIGIN=http://localhost:3000

DATABASE_URL=mysql://user:password@127.0.0.1:3306/unobash

SESSION_COOKIE_NAME=unobash_session
SESSION_TOKEN_PEPPER=replace_with_long_random_secret
CSRF_SECRET=replace_with_long_random_secret

REALTIME_TRANSPORT=long-poll
LONG_POLL_TIMEOUT_MS=25000
ROOM_IDLE_EXPIRY_MINUTES=120
RECONNECT_GRACE_SECONDS=90

LOG_LEVEL=info
TRUST_PROXY=true
```

Production values belong in Hostinger environment variables. `.env` is ignored
by Git. Logs must redact cookies, authorization headers, tokens and database
credentials.

## 15. Testing Strategy

### Rule-engine unit tests

- All deck counts and unique physical card instances.
- Deterministic shuffle fixture.
- Number/color/action matching.
- Draw and play-only-drawn-card behavior.
- Skip, Reverse and two-player Reverse.
- Draw Two and optional stacking.
- Wild color selection.
- Legal/illegal Wild Draw Four and both challenge outcomes.
- UNO call, valid catch, late catch and duplicate catch.
- Opening discard effects.
- Draw-pile recycle while retaining top discard.
- Last-card penalty resolution.
- Quick win, score calculation and score-target win.
- Player disconnect/forfeit edge cases.

### Service/integration tests

- Create, join, full room, started room and duplicate name.
- Host-only settings/start/remove/transfer actions.
- Personalized snapshots never leak opponent cards.
- Concurrent card actions: exactly one wins the row lock/version race.
- Same idempotency key produces one state transition.
- Reconnect resumes the same hand and seat.
- Event cursor replay and state-gap recovery.
- Expired session, room and turn deadline handling.
- Transaction rollback leaves no partial card movement.

### Browser end-to-end tests

- Two to four isolated browser contexts play a complete round.
- Create-link-join flow across separate sessions.
- Refresh during own turn and during wild selection.
- Temporary offline/reconnect flow.
- Desktop 1440px, tablet, 390px mobile and smaller supported viewport.
- Keyboard-only interaction.
- Sound preference persistence.
- Winner/rematch/return-home flow.

### Non-functional tests

- Load test at expected launch concurrency.
- Action response latency and event delivery measurements.
- MySQL connection-pool exhaustion test.
- Rate-limit and malformed-payload tests.
- Dependency/security scan.
- Hostinger staging smoke test using production-like environment variables.

## 16. Observability and Operations

- JSON logs with `requestId`, `roomId`, `matchId`, `playerId` and action type.
- Never log a full hand, raw token or secret.
- Health endpoints:
  - `/health/live` for process liveness;
  - `/health/ready` for database readiness.
- Metrics captured initially through structured logs:
  - rooms created/joined/started/completed;
  - action acceptance/rejection counts;
  - reconnect success rate;
  - event delivery delay;
  - API latency and error rate;
  - active rooms/players;
  - database pool utilization.
- Error reporting may be added after privacy review.
- Daily database backup policy plus documented restore procedure.
- Pre-deployment database backup for every destructive migration.
- Forward-only migrations with a tested application rollback strategy.

## 17. Implementation Phases

### Phase 0 - foundation

- Preserve current static build as a reference snapshot.
- Initialize workspace, TypeScript, linting, formatting and test runner.
- Add `.env.example`, Prisma and local MySQL setup.
- Define shared contracts and error codes.

Exit: clean install, development servers, database migration and CI checks work.

### Phase 1 - pure game engine

- Deck, shuffle, dealing and deterministic state transitions.
- Official classic rules and scoring.
- Optional rule flags behind explicit settings.
- Exhaustive unit tests before networking.

Exit: rule suite passes with no UI or database dependency.

### Phase 2 - rooms, sessions and MySQL

- Guest session and secure cookie.
- Room create/join/ready/settings/host controls.
- Lobby snapshots, transaction rules and expiration.
- Prisma migrations and seed tooling.

Exit: separate browsers share a real database-backed lobby.

### Phase 3 - multiplayer match service

- Match/round/card persistence.
- Server-authoritative actions and row locking.
- Event ledger, long polling and reconnect.
- Timers, UNO catch, challenge and round scoring.

Exit: multiple browsers complete a valid match with refresh recovery.

### Phase 4 - premium frontend

- Componentize home, lobby and game using the existing visual direction.
- Fix all responsive overflow and mobile interaction issues.
- Add refined motion, sound, feedback and accessibility.
- Build winner, score and rematch experiences.

Exit: desktop/mobile visual review plus end-to-end interaction approval.

### Phase 5 - hardening

- Rate limits, CSRF/origin checks and privacy projections.
- Concurrency, load, error and recovery tests.
- Logs, health routes, retention cron and backup procedure.

Exit: security and failure-mode checklist passes on staging.

### Phase 6 - Hostinger release

- Confirm actual Hostinger plan before choosing managed or VPS profile.
- Create production MySQL and environment variables.
- Deploy to a temporary/staging domain first.
- Run migration, smoke tests and real multi-device match.
- Back up existing production target before any replacement.
- Deploy production, verify behavior, logs and database writes.
- Keep a tested rollback release.

Exit: a real multi-device match completes on the production domain and reconnect
works; build success or HTTP 200 alone is not acceptance.

## 18. Definition of Done

The product is complete only when all of the following are true:

- A room created on one device can be joined from other independent devices.
- Each player sees only their own cards.
- Invalid or simultaneous actions cannot corrupt match state.
- All official default rules and documented house-rule switches are tested.
- Refresh/reconnect restores the correct player, hand and turn.
- A complete quick match and score-target match work end to end.
- Desktop and mobile screens have no unintended horizontal clipping.
- Keyboard, focus, reduced motion and non-color card cues are usable.
- Database migrations run on a clean MySQL database.
- No secret is present in Git or browser assets.
- Staging and production have health checks, structured logs and backups.
- Hostinger deployment profile matches the actual hosting plan.
- Production is verified with real player behavior, not only a successful build.

## 19. Decisions to Confirm Before Coding

These choices materially affect implementation and must be approved before their
respective phase, but they do not block the rule-engine foundation:

1. Actual Hostinger plan: Web/Cloud managed Node.js or VPS.
2. Guest-only MVP versus login/profile in the first release.
3. Quick Match only at launch or Championship included immediately.
4. Maximum players: current UI choices or full official 2-10 range.
5. Which house rules launch in v1.
6. Turn timer and disconnect/forfeit policy.
7. Whether existing UNO/card artwork has production usage rights.
8. Final product/domain name and privacy/terms requirements.

Recommended defaults: guest-first, both Quick and Championship modes, 2-10
players, official rules by default, optional same-type stacking and Seven-Zero,
30-second timer optional, 90-second reconnect grace, and Hostinger VPS for the
best real-time experience.

## 20. Branding and Legal Check

The classic gameplay can be implemented as a rules engine, but production use of
the UNO name, logo, branded card faces, music and downloaded artwork requires a
separate rights review. Publicly downloadable files are not automatically
licensed for commercial reuse. If rights are unavailable, keep the gameplay and
replace protected branding/art with an original name, symbols, sound and card
design before public or commercial launch.

## 21. Reference Sources

- Mattel classic UNO instruction sheet: 108-card deck, setup, actions, challenge,
  UNO call, scoring and house-rule definitions:  
  <https://service.mattel.com/instruction_sheets/UNO%20Basic%20IS.pdf>
- Hostinger managed Node.js plan limits, including the 120-second request limit
  and no inbound WebSockets/always-running workers:  
  <https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/>
- Hostinger Node.js application deployment and supported frameworks/runtimes:  
  <https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/>
- Hostinger MySQL connection guidance for Node.js, including `127.0.0.1` and
  environment variables:  
  <https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/>

---

This document is the implementation contract for the next phase. Code should not
silently change a rule, data contract, security boundary or deployment assumption;
any such change must update this document and its tests.
