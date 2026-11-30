# Pocket — API Reference

> **Status:** Verified against `apps/api/src/server.ts`, `apps/api/src/device-tokens.ts`,
> `apps/api/src/folders.ts` and the web route handlers in `apps/web/src/app/**/route.ts` on
> `development` (2026-11-30). If code and this file disagree, the code wins — fix this file in
> the same PR that changes the code.
> Related: [ARCHITECTURE.md](ARCHITECTURE.md) · [DATABASE.md](DATABASE.md).

---

## 1. Base URLs and deployments

| Surface | Base | Who calls it |
|---|---|---|
| API gateway (`pocket-api`, `SERVICE_MODE=gateway`) | Render URL (in `EXPO_PUBLIC_API_URL` / web `API_URL`) | Mobile app, web server, browser direct uploads |
| Auth worker (`pocket-auth-worker`, `SERVICE_MODE=worker`) | `AUTH_WORKER_URL` | Gateway only (also reachable publicly, but requires `SESSION_SECRET`) |
| Local (`SERVICE_MODE=all`) | `http://127.0.0.1:4000` (from `API_URL`/`PORT`) | Local web + app |
| Web BFF routes | Vercel web origin | The browser (cookie session) |

All JSON bodies are UTF-8. All JSON responses carry `ok: boolean`.

## 2. Authentication schemes

| Scheme | Header(s) | Accepted by | Notes |
|---|---|---|---|
| **Server secret** | `Authorization: Bearer <SESSION_SECRET>` + `x-pocket-session: <32 lowercase hex>` | gateway (folders, proxy) and worker | Used by the web server and by the gateway → worker hop. Compared with SHA-256 + `timingSafeEqual`. |
| **Device token** | `Authorization: Bearer pkt_<43 base64url chars>` | **gateway only** | Gateway hashes it, looks up `Device`, then rewrites the request to the server-secret scheme with the device's `sessionId` (any client `x-pocket-session` / `x-upload-ticket` is dropped). Unknown/revoked → `401 DEVICE_SIGNED_OUT`. |
| **Upload ticket** | `x-upload-ticket: <sessionId>.<expiresAtMs>.<hex HMAC-SHA256(SESSION_SECRET, "sessionId.expiresAtMs")>` | worker (via gateway) | Only for `POST /api/files`. Issued by web `GET /files/upload`, valid 30 min. |
| **Cookie** | `pocket_session=<32 hex>` (HttpOnly) | web BFF routes and pages | Set by web middleware; the web server turns it into the server-secret scheme. |
| None | — | `/health`, `/keepalive`, `POST /api/devices`, `OPTIONS` | |

`x-pocket-session` must match `/^[a-f0-9]{32}$/` (lowercase) or the request gets `401 UNAUTHORIZED`
("Sign in on this device first.").

## 3. Conventions

### Success
`{ "ok": true, ...payload }` with `200` (or `201` for creates).

### Errors
```json
{ "ok": false, "code": "NOT_FOUND", "message": "Not found." }
```
- `code` is a stable machine code (see §6); `message` is a user-safe English sentence that clients
  may show directly.
- Status mapping for thrown `AppError`s in the worker: `FILE_TOO_LARGE` → 413;
  `INVALID_FILE_NAME`, `AUTH_NOT_WAITING` → 400; `UNAUTHORIZED` → 401; **everything else → 500**
  (including `FILE_NOT_FOUND`, `UPLOAD_FAILED`, Telegram errors). Unknown errors become
  `500 API_FAILED` "The request could not be completed."
- **Auth step errors are not HTTP errors:** `POST /api/auth` always answers `200`; on failure it
  returns `ok:false` plus the current auth status and a `message` (no `code` field).

### Validation
- JSON bodies (auth, devices, folders) are limited to **8192 bytes**; oversize or invalid JSON →
  `500 API_FAILED` (auth/devices) or `400 INVALID_REQUEST` (folder routes).
- Uploads: `Content-Length` > 2000 MiB → `413` before reading; streamed size also enforced;
  `Content-Length` mismatch → `500 UPLOAD_FAILED`; empty body → `500 FILE_NOT_FOUND`.
- File names: `x-file-name` (URI-encoded allowed) → `sanitizeFileName`; unusable → `400 INVALID_FILE_NAME`.
- IDs in paths are URI-decoded; unknown or not-owned IDs → `404 NOT_FOUND` (never 403, to avoid
  leaking existence).

### Pagination and filtering
**None.** `GET /api/files` returns all non-deleted files of the user, newest first
(`createdAt DESC`). Filtering by type (photos/videos/documents), by folder and search are done
client-side, except `GET /api/folders/:id/files` which filters by folder server-side.
Future: cursor pagination (`?cursor=&limit=`) once libraries grow (not built).

### Common object shapes
```ts
// PublicFile (GET /api/files, folder files, upload response)
{ id: string; name: string; mimeType: string; size: number; status: 'UPLOADED' | string;
  thumbnailStatus: 'PENDING' | 'READY' | 'FAILED' | 'MISSING'; folderId: string | null;
  createdAt: string /* ISO 8601 */ }

// Account (GET /api/me)
{ userId: string; telegramUserId: string; folderId: string /* root "My Drive" */; folderName: string }

// AuthStatus (GET/POST/DELETE /api/auth)
{ ready: boolean;
  step: 'phone' | 'code' | 'password' | 'email' | 'emailCode' | 'name' | 'starting' | 'ready';
  hint: string | null;      // e.g. 2FA password hint, masked email
  delivery: string | null;  // e.g. 'Telegram', 'SMS', 'Fragment'
  retry: boolean;           // true after a wrong value
  message: string | null }  // user-facing notice

// PublicFolder
{ id: string; name: string; fileCount: number; createdAt: string; updatedAt: string }

// PublicProfile
{ name: string /* displayName ?? telegramName */; displayName: string | null; telegramName: string;
  initials: string; avatar: 'initials' | 'emoji' | 'image'; avatarEmoji: string | null;
  avatarVersion: string /* changes on every profile change; use it to bust a cached photo */ }

// PublicDevice
{ id: string; name: string; platform: 'ios' | 'android'; createdAt: string; lastSeenAt: string | null }
```

## 4. API endpoints (gateway / worker)

Legend — **Where:** G = answered by the gateway, W = answered by the worker (gateway proxies),
A = all-in-one local mode answers everything. **Auth:** S = server secret, D = device token
(gateway rewrites to S), T = upload ticket, — = none.

| # | Method & path | Where | Auth | Purpose |
|---|---|---|---|---|
| 1 | `GET`/`HEAD /health` | G, W | — | Liveness |
| 2 | `GET`/`HEAD /keepalive` | G, W | — | Same as `/health`, for uptime pingers |
| 3 | `OPTIONS *` | G, W | — | CORS preflight → `204` |
| 4 | `POST /api/devices` | G | — | Register an app install, get a device token |
| 5 | `GET /api/devices/current` | G | D | This device's info |
| 6 | `DELETE /api/devices/current` | G (+W) | D | Revoke token, then sign out of Telegram |
| 7 | `GET /api/auth` | W | S/D | Auth status (`?start=1` boots a TDLib client) |
| 8 | `POST /api/auth` | W | S/D | Submit a sign-in value, registration name, or reset |
| 9 | `DELETE /api/auth` | W | S/D | Sign out (log out TDLib, delete session dir) |
| 10 | `GET /api/me` | W | S/D | Account + root folder |
| 11 | `GET /api/files` | W | S/D | Sync with Saved Messages, list files |
| 12 | `POST /api/files` | W | S/D/T | Upload one file (raw body) |
| 13 | `GET /api/files/:id/download` | W | S/D | Download original (attachment, Range) |
| 14 | `GET /api/files/:id/preview` | W | S/D | Inline preview (image thumbnail or original, Range) |
| 15 | `DELETE /api/files/:id` | W | S/D | Delete from Telegram + mark deleted |
| 16 | `GET /api/folders` | G | S/D | List user folders |
| 17 | `POST /api/folders` | G | S/D | Create folder |
| 18 | `PATCH /api/folders/:id` | G | S/D | Rename folder |
| 19 | `DELETE /api/folders/:id` | G | S/D | Delete folder (files → root) |
| 20 | `GET /api/folders/:id/files` | G | S/D | Files in a folder (or root) |
| 21 | `POST /api/files/move` | G | S/D | Move files to a folder / root |
| 22 | `GET /api/profile` | G | S/D | Display name + avatar |
| 23 | `PATCH /api/profile` | G | S/D | Change display name and/or emoji avatar |
| 24 | `GET`/`HEAD /api/profile/avatar` | G | S/D | Profile photo (JPEG) |
| 25 | `PUT /api/profile/avatar` | G | S/D | Upload a profile photo (raw body) |
| 26 | `DELETE /api/profile/avatar` | G | S/D | Back to initials (clears photo and emoji) |
| — | anything else under `/api/` | W | S/D | `404 NOT_FOUND` |

### 4.1 Health
`GET|HEAD /health`, `/keepalive` → `200`
```json
{ "ok": true, "mode": "gateway", "liveSessions": 0, "readySessions": 0 }
```
(`HEAD` returns headers only.) No secrets or user data.

### 4.2 Devices (gateway)
**`POST /api/devices`** — body `{ "name": "Pixel 8", "platform": "android" }`
- `name` trimmed, 1–64 chars; `platform` ∈ `ios | android`.
- `201 { ok, token: "pkt_…", device: PublicDevice }` — the token is shown **once**; the server
  keeps only its SHA-256 hash and creates a fresh 32-hex worker session id for the device.
- Errors: `400 INVALID_DEVICE` ("Send a device name and platform (ios or android)."),
  `500 API_FAILED` (bad JSON / > 8 KB / DB error).
- **Not rate limited** (roadmap).

**`GET /api/devices/current`** (D) → `200 { ok, device: PublicDevice }`.
**`DELETE /api/devices/current`** (D) → revokes the token first, then continues as
`DELETE /api/auth` → `200 { ok:true, ...AuthStatus(step:"phone") }`.
- Errors: `401 DEVICE_SIGNED_OUT` (unknown/revoked token, for **any** `/api/*` call with a
  `pkt_` token), `401 UNAUTHORIZED` (no device token on `/api/devices/current`),
  `404 NOT_FOUND` (other methods), `502 UPSTREAM_FAILED` (worker down during the sign-out half;
  the token is already revoked).

### 4.3 Auth (worker)
**`GET /api/auth[?start=1]`**
- Without `start=1` and no live TDLib client for this session: `200 { ok:true, ready:false, step:"phone", … }` (does not boot TDLib).
- With `start=1` (or a live client): boots/gets the session's TDLib client →
  `200 { ok:true, ...AuthStatus }`; `step:"starting"` while TDLib initialises.

**`POST /api/auth`** — one of:
| Body | Meaning |
|---|---|
| `{ "value": "+15551234567" }` | Answer the current step (phone, code, password, email, email code) |
| `{ "firstName": "Ayush", "lastName": "S" }` | Registration for a new Telegram number (`step:"name"`) |
| `{ "reset": true }` | Destroy this session's TDLib client and start over |

Responses: `200 { ok:true, ...AuthStatus }` or `200 { ok:false, ...AuthStatus, message }`.
Messages come from Telegram error codes (see §6.2), e.g. `PHONE_CODE_INVALID` → "The code is incorrect. Try again."

**`DELETE /api/auth`** → logs out TDLib (best effort), removes the session directory →
`200 { ok:true, ready:false, step:"phone", … }`.

Common errors: `401 UNAUTHORIZED` (missing/bad secret or session id), `500 API_FAILED`
(bad JSON / > 8 KB).

### 4.4 Account
**`GET /api/me`** → `200 { ok:true, account: Account }`. Creates `User`, `TelegramSession` and
the root folder on first call after sign-in.
Errors: `401 NOT_AUTHORIZED` ("Sign in with your Telegram account first.") until Telegram is
ready — applies to every route below.

### 4.5 Files (worker)
**`GET /api/files`** → `200 { ok:true, files: PublicFile[] }`
- First reconciles with Saved Messages (full or quick scan, see ARCHITECTURE §5.5); a failed
  scan changes nothing, is logged, and stored metadata is returned. Queues image thumbnails (if Redis enabled).

**`POST /api/files`** — raw bytes body.
| Header | Required | Notes |
|---|---|---|
| `x-file-name` | yes | Original name, may be `encodeURIComponent`-encoded |
| `content-length` | recommended | Checked against 2000 MiB and the received size |
| `content-type` | no | Ignored; MIME type comes from the extension |
| auth | yes | S/D, or `x-upload-ticket` (browser direct upload) |

→ `201 { ok:true, file: PublicFile }` (file lands in the root folder; move it with #21).
Errors: `400 INVALID_FILE_NAME`, `413 FILE_TOO_LARGE`, `500 FILE_NOT_FOUND` (empty body),
`500 UPLOAD_FAILED` / `UPLOAD_TIMEOUT` / `FLOOD_WAIT` / `TDLIB_*` (Telegram side),
`500 API_FAILED`.

**`GET /api/files/:id/download`** → `200` (or `206` with `Range`) binary stream.
Headers: `content-type` (stored MIME), `content-length`, `accept-ranges: bytes`,
`content-range` (206), `content-disposition: attachment; filename="<name>"`.
Errors: `404 NOT_FOUND` (unknown/not owned/deleted; also when Telegram says the message is gone —
the row is then marked `DELETED`), `416` (unsatisfiable range, empty body,
`content-range: bytes */<size>`), `500 DOWNLOAD_FAILED`.

**`GET /api/files/:id/preview`** → like download but `content-disposition: inline`. For
`image/*`: if a Telegram thumbnail is `READY` it returns the JPEG thumbnail
(`cache-control: private, max-age=86400`, no Range); otherwise it queues thumbnail generation
(Redis lock) and streams the original.

**`DELETE /api/files/:id`** → deletes the Telegram message (revoke), marks the row `DELETED` →
`200 { ok:true, file: PublicFile(status:"DELETED") }`.
Errors: `404 NOT_FOUND`, `500 DELETE_FAILED`.

### 4.6 Folders (gateway)
The gateway first resolves the account by calling the worker's `GET /api/me` (3 attempts,
800 ms × attempt backoff, 45 s timeout each). Then:

| Endpoint | Request | Success | Errors |
|---|---|---|---|
| `GET /api/folders` | — | `200 { ok, rootFolderId, folders: PublicFolder[] }` (name A→Z, `fileCount` = non-deleted files) | — |
| `POST /api/folders` | `{ name }` (trimmed, inner whitespace collapsed, 1–64, no control chars) | `201 { ok, folder }` | `400 INVALID_FOLDER_NAME`, `409 FOLDER_EXISTS` (case-insensitive) |
| `PATCH /api/folders/:id` | `{ name }` | `200 { ok, folder }` | `400 INVALID_FOLDER_NAME`, `409 FOLDER_EXISTS`, `404 NOT_FOUND` (incl. the root id) |
| `DELETE /api/folders/:id` | — | `200 { ok, movedFiles }` (files moved to root, nothing deleted in Telegram) | `404 NOT_FOUND` |
| `GET /api/folders/:id/files` | — | `200 { ok, files: PublicFile[] }` (root id allowed) | `404 NOT_FOUND`, `405 METHOD_NOT_ALLOWED` |
| `POST /api/files/move` | `{ fileIds: string[1..200], folderId: string \| null }` (`null` = root) | `200 { ok, moved, folderId }` (only the caller's non-deleted files are moved; duplicates ignored) | `400 INVALID_FILES`, `404 NOT_FOUND` (target folder) |

All folder routes also return: `400 INVALID_REQUEST` (bad JSON), `401 UNAUTHORIZED`,
`401 NOT_AUTHORIZED`, `405 METHOD_NOT_ALLOWED`, `502 UPSTREAM_FAILED` (worker unavailable),
`500 CONFIG_MISSING` (gateway without `AUTH_WORKER_URL`).

### 4.7 Profile (gateway)
DB-only, so the gateway answers these itself (same account lookup as folders: the worker's
`GET /api/me`); nothing changes on the auth worker. Every response with a profile is
`200 { ok, profile: PublicProfile }`.

| Endpoint | Request | Errors |
|---|---|---|
| `GET /api/profile` | — | `404 NOT_FOUND` (no user row) |
| `PATCH /api/profile` | JSON with `displayName` and/or `avatarEmoji`. `displayName`: trimmed, inner whitespace collapsed, 1–40 characters, no control/bidi characters; `null` or `""` resets to the Telegram name. `avatarEmoji`: exactly one emoji grapheme (ZWJ sequences, skin tones, flags OK); it replaces any photo; `null` clears it | `400 INVALID_DISPLAY_NAME`, `400 INVALID_EMOJI`, `400 INVALID_REQUEST` (bad JSON or neither field) |
| `GET /api/profile/avatar` | — → binary `image/jpeg`, `cache-control: private, max-age=86400`, `etag` | `404 NOT_FOUND` (no photo) |
| `PUT /api/profile/avatar` | Raw body, `content-type` `image/jpeg`, `image/png`, `image/webp` or `image/gif`, ≤ 5 MiB. The API center-crops it, shrinks it to 256×256, strips metadata (EXIF/GPS) and stores a JPEG ≤ 100 KB; it replaces any emoji | `400 INVALID_IMAGE` (wrong type or not decodable), `413 IMAGE_TOO_LARGE` |
| `DELETE /api/profile/avatar` | — | — |

Profile routes also return `401 UNAUTHORIZED`, `401 NOT_AUTHORIZED`, `405 METHOD_NOT_ALLOWED`,
`502 UPSTREAM_FAILED`, `500 CONFIG_MISSING` like folders.

### 4.8 Gateway proxy behaviour
- Everything under `/api/*` not handled above is streamed to `AUTH_WORKER_URL` with the same
  method, path, query and headers (after device-token rewrite).
- `GET`/`HEAD`/`OPTIONS` are retried up to 3 times on `502/503/504` or network errors
  (sleep 800 ms × attempt) — covers Render cold starts. Non-idempotent requests are not retried.
- Timeout 45 s idle per attempt. Failure → `502 { ok:false, code:"UPSTREAM_FAILED", message:"Auth worker is unavailable." }`.
- `500 CONFIG_MISSING` if `AUTH_WORKER_URL` is unset.

## 5. Web BFF endpoints (`apps/web`, Vercel)

All use the `pocket_session` cookie; the server calls the API with the server secret.

| Method & path | Purpose | Response |
|---|---|---|
| `GET /session[?start=1]` | Auth status for the login form | `AuthStatus & {ok}`; transient failures (cold start, `UPSTREAM_FAILED`) are reported as `{ ok:true, step:"starting", message }` so the form keeps polling; hard failures as `{ ok:false, ready:false, step:"offline", message }` |
| `POST /session` | Submit `{value}` / `{firstName,lastName}` / `{reset:true}` | Same as `POST /api/auth` |
| `DELETE /session` | Sign out + clear cookie | Same as `DELETE /api/auth` |
| `GET /files/upload` | Direct-upload target | `{ ok:true, uploadUrl:"<API>/api/files", ticket }` or `{ ok:false }` |
| `POST /files/upload` | Fallback upload proxy (raw body + `x-file-name`) | `{ ok:true, message:"Saved in your account.", file }`; `413` > 2 GB; `400` no body; `500` other |
| `GET /files/:id/preview` | Inline image/video, forwards `Range` | Binary (`cache-control: private, max-age=300, stale-while-revalidate=30`); `415` for other types; upstream status on error |
| `GET /files/:id/download` | Download (no Range forwarding) | Binary with upstream `content-type`/`content-disposition` |
| `GET /files` | **Legacy** JSON for the pre-token mobile build | `{ ok, account, files }` or `{ ok:false, message }` (always 200) |
| `DELETE /files/:id` | **Legacy** JSON delete | `{ ok, message }` (always 200) |
| `GET /profile/avatar` | The signed-in user's profile photo (pages add `?v=<avatarVersion>`) | JPEG (`private, max-age=86400`); `404` when there is no photo |

Server actions (`apps/web/src/app/actions.ts`, called from React, not HTTP-stable):
`deleteAction(formData{id})`, `createFolderAction(name)`, `renameFolderAction(id,name)`,
`deleteFolderAction(id)`, `moveFilesAction(fileIds, folderId|null)` → `{ ok, message, … }` and
`revalidatePath`. Profile: `saveProfileNameAction(name|null)`, `setProfileEmojiAction(emoji)`,
`uploadProfilePhotoAction(formData{photo})` (JPEG/PNG/WebP/GIF ≤ 5 MB, checked before the API call),
`resetProfileAvatarAction()` → `{ ok, message, profile? }`.

## 6. Error codes

### 6.1 HTTP-level codes
| Code | Status | Where | Meaning |
|---|---|---|---|
| `UNAUTHORIZED` | 401 | G, W | Missing/invalid server secret, ticket or session id |
| `DEVICE_SIGNED_OUT` | 401 | G | Device token unknown or revoked → app must sign in again |
| `NOT_AUTHORIZED` | 401 | W, G folders/profile | Telegram sign-in not complete for this session |
| `INVALID_DEVICE` | 400 | G | Bad `{name, platform}` |
| `INVALID_REQUEST` | 400 | G folders/profile | Body is not JSON (or a profile PATCH with no fields) |
| `INVALID_DISPLAY_NAME` | 400 | G | Display name rule failed |
| `INVALID_EMOJI` | 400 | G | `avatarEmoji` is not a single emoji |
| `INVALID_IMAGE` | 400 | G | Avatar upload is not a JPEG/PNG/WebP/GIF image |
| `INVALID_FOLDER_NAME` | 400 | G | Folder name rule failed |
| `INVALID_FILES` | 400 | G | `fileIds` empty, > 200 or not strings |
| `INVALID_FILE_NAME` | 400 | W | Unusable file name |
| `AUTH_NOT_WAITING` | 400* | W | Value sent when Telegram isn't asking (*inside `POST /api/auth` it is a 200 `ok:false`) |
| `NOT_FOUND` | 404 | G, W | Unknown route, file or folder (or not owned) |
| `METHOD_NOT_ALLOWED` | 405 | G | Wrong method on a folder or profile route |
| `FOLDER_EXISTS` | 409 | G | Duplicate folder name |
| `FILE_TOO_LARGE` | 413 | W, web | > 2000 MiB |
| `IMAGE_TOO_LARGE` | 413 | G | Avatar upload > 5 MiB |
| (no body) | 416 | W | Range not satisfiable |
| `CONFIG_MISSING` | 500 | G, W boot | `SESSION_SECRET` < 16 chars, `DATABASE_URL` or `AUTH_WORKER_URL` missing |
| `API_FAILED` | 500 | G, W | Unexpected error / bad small JSON |
| `UPSTREAM_FAILED` | 502 | G | Worker unreachable after retries |

### 6.2 Telegram / storage codes (`services/telegram/src/errors.ts`)
Returned as `500 {code,message}` from file routes, or as `message` inside `POST /api/auth`:
`PHONE_NUMBER_INVALID`, `PHONE_CODE_INVALID`, `PHONE_CODE_EMPTY`, `PHONE_CODE_EXPIRED`,
`PASSWORD_HASH_INVALID`, `EMAIL_ADDRESS_INVALID`, `EMAIL_CODE_INVALID`, `FLOOD_WAIT`, `AUTH_PREMIUM_REQUIRED`,
`TELEGRAM_AUTH_FAILED`, `REGISTRATION_INVALID`, `NOT_AUTHORIZED`, `SAVED_MESSAGES_MISMATCH`,
`UPLOAD_FAILED`, `UPLOAD_TIMEOUT`, `DOWNLOAD_FAILED`, `DELETE_FAILED`, `FILE_NOT_FOUND`,
`METADATA_FAILED`, `TDLIB_*` (e.g. `TDLIB_BINARY_MISSING`, `TDLIB_START_TIMEOUT`), `API_FAILED`.
Full list with messages: `services/telegram/src/errors.ts`.

## 7. External APIs used

| API | Through | Calls |
|---|---|---|
| Telegram MTProto | TDLib (`tdl`) in the worker | `setTdlibParameters`, auth (`setAuthenticationPhoneNumber`, `checkAuthenticationCode`, `checkAuthenticationPassword`, email, `registerUser`), `setAuthenticationEmailAddress`, `checkAuthenticationEmailCode`, `getMe`, `createPrivateChat` (Saved Messages), `getChatHistory`, `getMessage`, `getMessageProperties`, `getRemoteFile`, `sendMessage(inputMessageDocument)`, `downloadFile`, `deleteMessages(revoke)`, `logOut` |
| Upstash Redis REST | `fetch` in `thumbnail-cache.ts` | `SETEX` meta (TTL `THUMBNAIL_META_TTL_SEC`), `SET … EX … NX` lock (TTL `THUMBNAIL_LOCK_TTL_SEC`), `LPUSH`/`RPOP` queue |
| PostgreSQL | Prisma | see DATABASE.md |
| GitHub Releases | browser link only | `releases/latest/download/pocket-android.apk` |
| EAS Update | `expo-updates` in the app | `u.expo.dev/<projectId>` |

## 8. Webhooks
None. Pocket neither sends nor receives webhooks.

## 9. Rate limiting
**None is implemented** in the gateway, worker or web. Telegram's own `FLOOD_WAIT` is the only
throttle (uploads retry after the wait). Highest-risk unauthenticated endpoint:
`POST /api/devices` (creates a DB row per call). See Decisions.

## 10. Environment variables (names only)
`TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, `USE_TEST_DC`, `DATABASE_URL`, `APP_URL`, `API_URL`,
`PORT`, `SESSION_SECRET`, `SERVICE_MODE`, `AUTH_WORKER_URL`, `TDLIB_DATA_DIR`,
`TDLIB_ENCRYPTION_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`,
`THUMBNAIL_REDIS_ENABLED`, `THUMBNAIL_QUEUE_ENABLED`, `THUMBNAIL_LOCK_TTL_SEC`,
`THUMBNAIL_META_TTL_SEC`, `NEXT_PUBLIC_ANDROID_APK_URL`, `EXPO_PUBLIC_API_URL`.
Purpose of each: [ARCHITECTURE.md §12](ARCHITECTURE.md#12-environment-configuration-names-only--never-commit-values).

## 11. Privacy rules
- Never return Telegram internal ids, session paths, phone numbers or tokens in responses
  (`PublicFile` omits Telegram ids; the device token is returned once at creation).
- Never log request bodies of auth routes; use `log()` from `services/telegram/src/logger.ts`,
  which redacts `password`, `code`, `phone*`, `email*`, `api_hash`, `*encryption_key`, `token`,
  `link`.
- File bytes pass through the worker (temp file during upload, TDLib cache during download) and
  are never written to the DB or logs.
- The browser never receives `SESSION_SECRET`, `TELEGRAM_API_HASH`, TDLib files or the TDLib key.

## 12. Failure handling (client guidance)
| Situation | Client should |
|---|---|
| `502/503/504`, network error, `step:"offline"` | Show "The drive API is temporarily unavailable. Retrying…" and retry with backoff |
| `step:"starting"` | Keep polling `GET /api/auth` (~1–2 s) |
| `401 DEVICE_SIGNED_OUT` | Delete stored token, go to sign-in |
| `401 NOT_AUTHORIZED` | Go to sign-in (session exists but Telegram not ready — e.g. worker redeployed) |
| `413` | Tell the user the 2 GB limit; don't retry |
| Upload `500` | Keep the file in the queue with "retry" |
| `404` on a file | Remove it from the local list (it was deleted elsewhere) |

## Decisions needing Ayush's approval
- **D-API1** Add rate limiting (e.g. per-IP token bucket in the gateway) to `POST /api/devices`, `POST /api/auth`, `POST /api/files`.
- **D-API2** Map `FILE_NOT_FOUND` / Telegram errors to more precise statuses (404/502) instead of 500.
- **D-API3** Remove the legacy web JSON routes `/files` and `/files/[id]`.
- **D-API4** Add server-side pagination to `GET /api/files` before libraries get large.
- **D-API5** Forward `Range` in the web download route (resumable browser downloads).
