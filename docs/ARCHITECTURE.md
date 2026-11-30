# Pocket — Architecture

> **Status:** Describes the system **as built** on `development` (v1.2.0, 2026-11-30).
> Verified against code in `apps/api/src/server.ts`, `apps/api/src/*.ts`, `services/*`,
> `apps/web/src/*`, `apps/mobile/src/*`, `prisma/schema.prisma`. Items marked **Assumption**
> are not visible in the repo (e.g. Render dashboard settings).
> Related: [PRD.md](PRD.md) · [DATABASE.md](DATABASE.md) · [API.md](API.md) · [DESIGN.md](DESIGN.md) · [../AGENTS.md](../AGENTS.md).
> Setup/run instructions: [../README.md](../README.md), mobile: [../apps/mobile/README.md](../apps/mobile/README.md).

---

## 1. Tech stack and why

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** (strict) everywhere | One language across API, web, app and shared types |
| Monorepo | **npm workspaces** (Node ≥ 22) | Zero extra tooling; shared `@telegram-drive/types` |
| API | **Raw `node:http`** server run with `tsx` (no framework) | Full control of streaming uploads/downloads up to 2 GB and Range responses; tiny surface |
| Telegram | **TDLib 1.8.67** via `tdl` + `prebuilt-tdlib` | Official full client library: real user login (not a bot), Saved Messages, 2 GB documents |
| Database | **PostgreSQL** (Supabase in prod) via **Prisma 6.19** | Relational metadata, migrations, typed client; free tier |
| Cache/queue | **Upstash Redis REST** (optional) | Free, HTTP-based (works on serverless/free hosts) thumbnail cache, lock and queue |
| Web | **Next.js 15** (App Router, RSC, server actions, route handlers), **React 19**, **Tailwind CSS 4**, gsap/lenis/motion/three (landing) | Server-side calls keep secrets off the browser; Vercel free hosting |
| Mobile | **Expo SDK 58**, React Native 0.88, expo-router, FlashList, Reanimated 4, expo-secure-store, expo-share-intent, expo-updates, expo-video, expo-image | One TS codebase, EAS free builds, OTA updates |
| Hosting | **Render** (API gateway + auth worker), **Vercel** (web), **EAS** (APK builds + updates), **GitHub Releases** (APK download) | All free tiers |
| Keep-alive | cron-job.org / UptimeRobot → `/keepalive` | Free Render instances sleep after idle |
| AI | **None.** Pocket has no AI/LLM features. (The code is *written* with AI coding agents — see AGENTS.md.) | — |

## 2. System overview

```mermaid
flowchart LR
  subgraph Clients
    B[Browser]
    A[Android app<br/>Expo]
  end
  subgraph Vercel
    W[Next.js web<br/>apps/web]
  end
  subgraph Render
    G[pocket-api<br/>SERVICE_MODE=gateway<br/>branch main, autoDeploy on]
    K[pocket-auth-worker<br/>SERVICE_MODE=worker<br/>branch development, autoDeploy OFF<br/>ephemeral disk: TDLib sessions]
  end
  DB[(Supabase Postgres<br/>metadata only)]
  R[(Upstash Redis<br/>optional)]
  T[[Telegram<br/>Saved Messages]]

  B -- cookie pocket_session --> W
  W -- Bearer SESSION_SECRET + x-pocket-session --> G
  B -. direct upload: x-upload-ticket .-> G
  A -- Bearer pkt_ device token --> G
  G -- devices + folders --> DB
  G -- proxy /api/* with Bearer SESSION_SECRET + x-pocket-session --> K
  K -- TDLib MTProto --> T
  K -- files, users, sessions --> DB
  K -- thumbnail cache/queue --> R
  P[cron-job.org / UptimeRobot] -- GET/HEAD /keepalive --> G
  P -- GET/HEAD /keepalive --> K
```

The **same API code** (`apps/api/src/server.ts`) runs in three modes selected by `SERVICE_MODE`:

| Mode | Handles | Used for |
|---|---|---|
| `all` (default) | Everything in one process | Local development |
| `gateway` | `/health`, `/keepalive`, device tokens (`/api/devices*`), folders (`/api/folders*`, `/api/files/move`); proxies every other `/api/*` to `AUTH_WORKER_URL` | Render `pocket-api` |
| `worker` | `/health`, `/keepalive`, auth, `/api/me`, files (list/upload/download/preview/delete); owns TDLib clients | Render `pocket-auth-worker` |

Why split: the gateway can be redeployed freely (auto-deploy from `main`) without touching the
worker, whose **ephemeral disk holds every user's TDLib session**. Redeploying or restarting the
worker signs everyone out. That is why the worker tracks `development` with auto-deploy **off**
and must only be redeployed deliberately.

## 3. Frontend architecture

### Web (`apps/web`)
- **App Router** groups: `(marketing)` → `/`, `/developer`; `(drive)` → `/drive`, `/settings`
  (layout calls `getAuthStatus()` and redirects to `/login` when not ready); `login/`,
  `download/`.
- **Session cookie** (`src/middleware.ts` + `src/lib/pocket-session.ts`): on `/login`,
  `/session`, `/drive*`, `/settings`, `/developer`, `/files/*` the middleware ensures a
  `pocket_session` cookie (32 lowercase hex, HttpOnly, SameSite=Lax, Secure in production,
  180 days) and forwards it as `x-pocket-session` to the server code.
- **All API calls are server-side** in `src/lib/drive-api.ts` (React Server Components, server
  actions in `src/app/actions.ts`, and route handlers). They send
  `Authorization: Bearer ${SESSION_SECRET}` + `x-pocket-session` to `API_URL`. The browser never
  sees `SESSION_SECRET`.
- **Route handlers (BFF):** `/session` (auth proxy for the login form), `/files/[id]/download`,
  `/files/[id]/preview` (forwards `Range`, only `image/*`/`video/*`), `/files/upload`
  (GET → signed direct-upload ticket; POST → proxied upload fallback), legacy JSON
  `/files` and `/files/[id]` DELETE (from the pre-device-token mobile build).
- **Uploads:** the browser first asks `GET /files/upload` for `{uploadUrl, ticket}` (HMAC of
  `sessionId.expiresAt` with `SESSION_SECRET`, 30 min) and POSTs raw bytes **directly to the API
  gateway** with `x-upload-ticket` + `x-file-name` (avoids Vercel body limits); if that fails it
  falls back to `POST /files/upload` through Next (`middlewareClientMaxBodySize: 3gb`,
  `proxyTimeout` 6 h in `next.config.ts`).
- **State:** server-rendered data + `router.refresh()` after mutations; local component state for
  upload queues/viewer. No client data library.

### Mobile (`apps/mobile`)
- **expo-router** file routes under `src/app` (see PRD §5). `src/state/pocket.tsx` is the app
  context: base URL from `EXPO_PUBLIC_API_URL`, device token, auth status, drive data, refresh,
  sign-out.
- **Device token flow** (`src/lib/device.ts`, `src/lib/api.ts`): first launch → `POST /api/devices`
  → `pkt_…` token stored in **SecureStore** (memory only on web export) → every call sends
  `Authorization: Bearer pkt_…` to the **gateway only**. `401 DEVICE_SIGNED_OUT` (or
  `UNAUTHORIZED`) → drop token → `/login`.
- **Data:** `GET /api/me` + `GET /api/files` + `GET /api/folders`; refresh on focus and
  pull-to-refresh; optimistic removal on delete; `src/lib/folders.ts` merges folder ids.
- **Media:** FlashList grids; image previews from `/api/files/:id/preview`; video thumbnails
  decoded **on device** (`expo-video` frame extraction, one at a time via `thumbnail-queue.ts`);
  downloads go to cache then the share sheet (`transfer.ts`).
- **Share target:** `expo-share-intent` (Android only) → `share-inbox.ts` queue → `/create`.
- **OTA:** `expo-updates`, channel `preview`, `runtimeVersion` policy `appVersion`.

## 4. Backend architecture (`apps/api`)

Request pipeline in `handleRequest` (order matters):

1. CORS headers when an `Origin` is sent (reflects the origin; allows only `POST, OPTIONS` and headers `content-type, content-length, x-file-name, x-upload-ticket` — i.e. for direct browser uploads), `OPTIONS` → 204.
2. `GET|HEAD /health`, `/keepalive` → `{ok, mode, liveSessions, readySessions}` (no auth).
3. **Gateway/all only:** `handleDeviceAuth` — `POST /api/devices` (public), and for a
   `Bearer pkt_…` request: hash → `Device` lookup → rewrite to
   `Bearer SESSION_SECRET` + `x-pocket-session: <device.sessionId>`; `GET/DELETE /api/devices/current`.
4. **Gateway/all only:** folder routes (`folders.ts`) and profile routes (`profile.ts`) — resolve the user by calling the worker's
   `GET /api/me`, then query Postgres directly.
5. **Gateway:** proxy anything else under `/api/*` to `AUTH_WORKER_URL` (45 s timeout; GET/HEAD
   retried 3× on 502/503/504 with 800 ms × attempt backoff; otherwise `502 UPSTREAM_FAILED`).
6. **Worker/all:** authenticate (upload ticket for `POST /api/files`, else Bearer
   `SESSION_SECRET` compared with `timingSafeEqual` on SHA-256 digests); require
   `x-pocket-session` = 32 hex; pick that session's TDLib client from `DeviceSessions`.
7. `/api/auth` routes (status/start, submit, register, reset, sign out).
8. Require Telegram ready (`401 NOT_AUTHORIZED`), `ensureAccount` (upsert `User`,
   `TelegramSession`, root folder), then `/api/me` and `/api/files*`. Unknown → `404 NOT_FOUND`.

Key modules:

| File | Responsibility |
|---|---|
| `server.ts` | HTTP server, routing, auth, uploads (stream to temp file → TDLib `sendMessage` document), downloads/preview (Range), list + sync, thumbnails, gateway proxy |
| `device-sessions.ts` | One TDLib client per session id under `TDLIB_DATA_DIR/sessions/<id>/{database,files}`; evicts **unready** sessions after 10 min idle |
| `device-tokens.ts` | `pkt_` token generation (32 random bytes, base64url), SHA-256 hashing, lookup, revoke, `lastSeenAt` throttled to 5 min |
| `folders.ts` | Folder CRUD + move, validation, error codes |
| `profile.ts`, `avatar-image.ts` | Display name + avatar (emoji / photo / initials); photos shrunk with `sharp` to a 256×256 JPEG ≤ 100 KB stored in `UserProfile` |
| `file-name.ts` | `sanitizeFileName`, `mimeTypeFor` |
| `thumbnail-cache.ts`, `thumbnail-jobs.ts` | Upstash meta/lock/queue; Telegram-thumbnail download jobs |
| `runtime-config.ts` | Loads root `.env`, Telegram config, data dir, encryption key, Redis config |
| `*-cli.ts`, `check-tdlib.ts`, `db-test.ts` | Developer smoke scripts (`npm run tdlib:*`, `db:test`) |

`services/telegram` (`@telegram-drive/telegram`): `TelegramStorageServiceImpl` wraps TDLib —
auth state machine (`auth-flow.ts`), Saved Messages chat, `listFiles` (paged history scan,
see §5.5), `sendDocumentWithRetry` (FLOOD_WAIT handling, 6 h deadline), download, delete
(`deleteMessages` with revoke), thumbnails, `errors.ts` (AppError codes + user messages),
`logger.ts` (JSON logs with redaction).

`services/metadata` (`@telegram-drive/metadata`): Prisma repository — accounts, files, folders,
sync reconciliation, upload records; `buildFileReference` refuses content-like keys so file bytes
can never be written to the DB.

`packages/types` (`@telegram-drive/types`): shared types and constants (`MAX_UPLOAD_BYTES` =
2000 MiB, `TelegramStorageService` interface, DTOs).

## 5. Data flow

### 5.1 Web sign-in
```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Next.js (Vercel)
  participant G as Gateway
  participant K as Worker
  participant T as Telegram
  B->>W: GET /login (middleware sets pocket_session cookie)
  B->>W: GET /session (poll)
  W->>G: GET /api/auth?start=1 (Bearer SESSION_SECRET, x-pocket-session)
  G->>K: proxy
  K->>K: DeviceSessions.get(sessionId) → new TDLib client
  K->>T: setTdlibParameters / auth state
  K-->>B: {ok, ready:false, step:"phone"}
  B->>W: POST /session {value:"+91…"}
  W->>G: POST /api/auth {value}
  G->>K: proxy
  K->>T: setAuthenticationPhoneNumber
  K-->>B: {step:"code", delivery:"Telegram"}
  B->>W: POST /session {value:"12345"} (then password if 2FA)
  K->>T: checkAuthenticationCode / checkAuthenticationPassword
  K-->>B: {ready:true, step:"ready"}
  B->>W: GET /drive → layout getAuthStatus() ready → render
```

### 5.2 Mobile device token + list
```mermaid
sequenceDiagram
  participant A as App
  participant G as Gateway
  participant DB as Postgres
  participant K as Worker
  A->>G: POST /api/devices {name, platform}
  G->>DB: insert Device(tokenHash=SHA256(token), sessionId=random 32 hex)
  G-->>A: 201 {token:"pkt_…", device}
  A->>A: SecureStore.set(token)
  A->>G: GET /api/files (Bearer pkt_…)
  G->>DB: find Device by tokenHash (not revoked), touch lastSeenAt ≤ 5 min
  G->>K: GET /api/files (Bearer SESSION_SECRET, x-pocket-session=device.sessionId)
  K->>K: listFiles(): paged getChatHistory (full or quick scan)
  K->>DB: syncSavedMessagesFiles (reconcile), listFiles
  K-->>A: 200 {ok, files}
```

### 5.3 Upload
```mermaid
sequenceDiagram
  participant C as Browser/App
  participant G as Gateway
  participant K as Worker
  participant T as Telegram
  participant DB as Postgres
  C->>G: POST /api/files (raw body, x-file-name, ticket or token)
  G->>K: proxy (streamed)
  K->>K: check Content-Length ≤ 2000 MiB, sanitize name
  K->>K: stream to TDLIB_DATA_DIR/tmp/<random>
  K->>T: sendMessage(Saved Messages, inputMessageDocument) + wait for upload
  T-->>K: message id, file id, remote id
  K->>DB: create File(status UPLOADED) + UploadJob(UPLOADED)
  K->>K: delete temp file
  K-->>C: 201 {ok, file}
  opt uploading inside a folder
    C->>G: POST /api/files/move {fileIds:[file.id], folderId}
  end
```
New uploads always land in the root "My Drive" folder; "upload into folder" on web and app is
upload followed by `POST /api/files/move`.

### 5.4 Download / preview
Client → (web BFF or gateway) → worker `GET /api/files/:id/download|preview` → ownership check
in DB → TDLib `downloadFile` (to the worker's TDLib files dir) → stream with `Content-Length`,
`Accept-Ranges`, `206` for ranges. Image preview first tries the Telegram thumbnail (status from
Redis meta, else DB). `FILE_NOT_FOUND` from Telegram → row marked `DELETED` → `404`.

### 5.5 Sync (on every `GET /api/files`)
`listFiles` pages through Saved Messages (`history-scan.ts`): a **full scan** (100 per page,
≤ 200 pages, ≤ 20 s) at most every 5 min per session, otherwise a **quick scan** of the newest
400 messages. It returns `{ files, complete }`; `complete` is true only when the scan reached the
start of the chat. Any failed page throws `SYNC_FAILED`: the reconcile is skipped, a
`files.sync` error line is logged, and stored metadata is returned.
`syncSavedMessagesFiles` then: (1) marks rows `DELETED` when no live message matches by message
id, remote id, or `name::size` — **only after a complete scan**; collapses duplicates; (2) imports
new documents into the root folder; restores a `DELETED` row (keeping its folder) when its exact
message id is seen again — safe because a Pocket delete verifies the Telegram message is gone
first and message ids are never reused.

## 6. Folder structure

```
pocket/
├─ AGENTS.md                 # rules for coding agents (read first)
├─ README.md                 # setup / run / deploy notes
├─ package.json              # npm workspaces, root scripts (test, typecheck, dev, start:api, db:*)
├─ .env.example              # env var NAMES (copy to .env; never commit .env)
├─ prisma/
│  ├─ schema.prisma
│  └─ migrations/<timestamp>_<name>/migration.sql
├─ packages/types/           # @telegram-drive/types — shared types/constants
├─ services/
│  ├─ telegram/              # @telegram-drive/telegram — TDLib wrapper, auth flow, errors, logger
│  └─ metadata/              # @telegram-drive/metadata — Prisma repository + sync
├─ apps/
│  ├─ api/                   # @telegram-drive/api — node:http server (gateway/worker/all)
│  ├─ web/                   # @telegram-drive/web — Next.js 15
│  │  └─ src/{app,components,lib,middleware.ts}
│  └─ mobile/                # @telegram-drive/mobile — Expo app
│     └─ src/{app,components,lib,state,theme.ts}
├─ scripts/                  # ensure-database.mjs (local Windows Postgres helper), etc.
├─ docs/                     # PRD, DESIGN, ARCHITECTURE, DATABASE, API (+ historical 00-plan)
└─ .cursor/rules/            # git-workflow-app.mdc, git-workflow-mobile.mdc
```

## 7. Database interaction

- Only the API (gateway for devices/folders, worker for everything else) talks to Postgres,
  through one `PrismaClient` per process. Web and mobile never connect to the DB.
- Repository functions in `services/metadata` always take `userId` and filter by it.
- Migrations run on API start (`npm run start:api` = `prisma migrate deploy && …`). See
  [DATABASE.md](DATABASE.md).

## 8. Authentication and authorization

| Hop | Mechanism |
|---|---|
| Browser → Next.js | `pocket_session` cookie (random 32-hex id, HttpOnly, SameSite=Lax, Secure in prod). It identifies a **TDLib session on the worker**, not a user. |
| Next.js → API | `Authorization: Bearer SESSION_SECRET` + `x-pocket-session` |
| Browser → API (direct upload only) | `x-upload-ticket: <sessionId>.<expiresMs>.<hmacSha256>` (30 min, POST `/api/files` only) |
| App → Gateway | `Authorization: Bearer pkt_<43 base64url>`; server stores SHA-256 hash only; revocable |
| Gateway → Worker | `Authorization: Bearer SESSION_SECRET` + `x-pocket-session` (same secret on both services) |
| Worker → Telegram | TDLib user session (phone login) per session id, encrypted with the TDLib key |
| Authorization | After Telegram is ready, `ensureAccount` maps the Telegram user id to `User.id`; every query filters by that `userId`. Folders on the gateway resolve the user via the worker's `/api/me`. |

## 9. API architecture
REST-ish JSON over HTTP, `{ok:true,…}` / `{ok:false, code, message}` envelopes, raw-body
uploads, streamed downloads with Range. Full contract: [API.md](API.md).

## 10. External services

| Service | Used by | Failure behaviour |
|---|---|---|
| Telegram (TDLib) | worker | Errors mapped to AppError codes; FLOOD_WAIT retried for uploads; list falls back to stored metadata if sync fails |
| Supabase Postgres | gateway, worker | Request fails with 500 `API_FAILED`/`METADATA_FAILED` |
| Upstash Redis | worker | Optional; all calls `.catch()` → thumbnails fall back to DB status / original image |
| Render | hosting | Cold starts → clients show "starting", gateway retries idempotent calls |
| Vercel | web | — |
| EAS Build/Update | mobile | Builds/updates are manual (`eas build`, `eas update`) |
| GitHub Releases | `/download` | Link points to `releases/latest/download/pocket-android.apk` |

## 11. AI integrations
None. No LLM calls, no embeddings, no AI-generated content in the product.

## 12. Environment configuration (names only — never commit values)

| Variable | Where | Purpose |
|---|---|---|
| `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` | worker (+ all) | Telegram app credentials (my.telegram.org) |
| `USE_TEST_DC` | worker | `true` → Telegram test DC |
| `DATABASE_URL` | gateway, worker | Postgres connection string |
| `SESSION_SECRET` | gateway, worker, web | Shared server secret (≥ 16 chars); Bearer between services and HMAC for upload tickets. **Must be identical everywhere.** |
| `APP_URL` | (legacy) | Web base URL (in `.env.example`) |
| `API_URL` | api, web | API base URL / listen port source; web server calls it |
| `PORT` | api | Listen port (Render sets it) |
| `SERVICE_MODE` | api | `all` \| `worker` \| `gateway` |
| `AUTH_WORKER_URL` | gateway | Worker base URL to proxy to |
| `TDLIB_DATA_DIR` | worker | TDLib data root (default `.tdlib-data`) |
| `TDLIB_ENCRYPTION_KEY` | worker | Fixed TDLib DB key; if unset, a key file is generated in the data dir (lost on redeploy) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | worker | Thumbnail cache |
| `THUMBNAIL_REDIS_ENABLED`, `THUMBNAIL_QUEUE_ENABLED`, `THUMBNAIL_LOCK_TTL_SEC`, `THUMBNAIL_META_TTL_SEC` | worker | Thumbnail tuning (defaults: enabled if Redis set, queue on, 30 s, 3600 s) |
| `NEXT_PUBLIC_ANDROID_APK_URL` | web | Optional override for the APK link |
| `EXPO_PUBLIC_API_URL` | mobile (EAS env `preview`) | Gateway URL baked into the bundle (public, not secret) |
| `EXPO_TOKEN` | CI/agent shell only | EAS auth — never print, never commit |

Local dev loads the root `.env` (API via `runtime-config.ts`, web via `loadRootEnv()`).

## 13. Error handling strategy
- Domain errors are `AppError(code, message)` (`services/telegram/src/errors.ts`); the API maps
  them to HTTP status (`FILE_TOO_LARGE` 413; `INVALID_FILE_NAME`, `AUTH_NOT_WAITING` 400;
  `UNAUTHORIZED` 401; everything else 500) and returns `{ok:false, code, message}` with a
  user-safe message. Unknown errors → `500 API_FAILED` with a generic message.
- Auth-step errors (wrong code, invalid phone…) are returned as `200 {ok:false, …status, message}`
  so the form can stay on the step.
- Logs are single-line JSON with sensitive keys redacted (`logger.ts`).
- Clients: never crash on network errors; show plain messages; retry idempotent reads.

## 14. Security boundaries
- **Trust boundary 1 (client ↔ server):** clients hold only an opaque session id (cookie), an
  upload ticket (30 min, upload only) or a device token. Telegram session files, the TDLib key,
  `TELEGRAM_API_HASH` and `SESSION_SECRET` stay on servers.
- **Trust boundary 2 (gateway ↔ worker):** shared `SESSION_SECRET`; the worker is still publicly
  reachable on Render, so the secret must be strong.
- **Ownership:** every DB read/write filters by the resolved `userId`.
- Input limits: JSON bodies ≤ 8 KB, uploads ≤ 2000 MiB, session id must be 32 hex, file names
  sanitised, folder names 1–64 chars, move ≤ 200 ids.
- **Known gaps:** no rate limiting; CORS reflects any origin for `POST` (an upload still needs a valid ticket);
  the upload ticket exposes the session id to page JavaScript (the cookie itself is HttpOnly);
  one TDLib encryption key for all sessions; worker disk is ephemeral.

## 15. Testing and deployment strategy
- Unit tests: `tsx --test` (node:test) in `services/telegram` and `services/metadata`, **Vitest**
  in `apps/api`, `apps/web`, `apps/mobile`. Root `npm test` runs telegram, metadata, api, web;
  mobile runs separately (`npm test -w @telegram-drive/mobile`). Typecheck: `npm run typecheck`.
  Exact commands in [AGENTS.md](../AGENTS.md#7-checks-to-run-before-every-pr).
- No end-to-end tests, no CI workflow in the repo (checks are run by the agent/dev before PRs).
- Deploy:
  - **Gateway** `pocket-api`: Render auto-deploys `main`.
  - **Worker** `pocket-auth-worker`: Render, branch `development`, auto-deploy **off**; manual
    redeploy only, and it signs everyone out.
  - **Web**: Vercel (production from `main`; **Assumption:** preview deployments for branches).
  - **Mobile**: EAS build (`preview` profile → APK) attached to a GitHub Release as
    `pocket-android.apk`; JS-only changes ship with `eas update --channel preview`.
  - **Assumption:** Render service settings (build/start commands, env) live only in the Render
    dashboard — there is no `render.yaml` in the repo.

## 16. MVP vs future architecture

| Built (MVP) | Future (not built) |
|---|---|
| Gateway + single worker with ephemeral disk | Persistent disk or external session storage + fixed `TDLIB_ENCRYPTION_KEY` |
| Sync on list (full scan ≤ every 5 min, quick scan otherwise) | Change-feed / incremental sync using `SyncState` |
| One-request uploads | Chunked/resumable uploads using `UploadJob` progress |
| No push | Push notifications |
| Flat folders | Nested folders (schema already has `parentId`) |
| Device tokens without user link | Device ↔ User link, devices list/revoke |
| No rate limiting | Rate limits on `POST /api/devices`, auth and uploads |
| Android only | iOS build + share extension |
| — | Gallery auto-backup with hash dedupe, offline cache |
