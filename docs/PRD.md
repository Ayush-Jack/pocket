# Pocket — Product Requirements (PRD)

> **Status:** Source of truth for product scope. Describes the system **as built** on
> `development` (= `main` at `ca70a74`, app version 1.2.0, 2026-11-30), plus a clearly marked
> roadmap. Where something is inferred rather than read from code, it is labelled **Assumption**.
>
> Related docs: [DESIGN.md](DESIGN.md) · [ARCHITECTURE.md](ARCHITECTURE.md) ·
> [DATABASE.md](DATABASE.md) · [API.md](API.md) · [../AGENTS.md](../AGENTS.md).
> The original pre-build plan (2026-10-09) is kept for history in
> [00-complete-project-flow-and-guidelines.md](00-complete-project-flow-and-guidelines.md); where
> it disagrees with this file, **this file and the code win**.

---

## 1. Problem, value proposition and target users

### Problem
People already keep files in Telegram **Saved Messages** because it is free, large (2 GB per
file on a normal account) and available on every device. But Saved Messages is a chat: there is
no drive view, no photo grid, no folders, no "all my documents" list, and no simple web or
mobile file manager on top of it.

### Value proposition
**Pocket — "Your Files. Your Space."** A personal drive (web + Android app) whose file bytes live
only in the user's **own** Telegram account (Saved Messages). Pocket adds a Google-Drive /
Google-Photos-style experience on top: upload, browse by type, photo timeline, preview, download,
delete, folders, search — without any third-party file host and without paying for storage.

- Files never leave the user's Telegram account; Pocket's database stores **metadata only**.
- The browser and the phone never see the Telegram session or the Telegram API hash.
- Same library everywhere: a file uploaded on the phone appears on the web and vice versa.

### Target users
- **Primary:** Ayush (the owner/operator) and a small number of people he invites — individuals
  who already use Telegram and want a free personal drive.
- **Secondary (future):** any Telegram user who self-hosts or is given access.
- **Assumption:** Pocket is a personal/small-group tool, not a multi-tenant SaaS. There is no
  sign-up, billing, admin panel or team features, and none are planned in this PRD.

---

## 2. Core user journeys and user stories

### J1 — Sign in with Telegram (web or app)
1. User opens the web app (`/login`) or the Android app.
2. Enters phone number (international format, e.g. `+91…`).
3. Enters the code Telegram sends (in-app Telegram message, SMS, Fragment, …).
4. If the account has 2-step verification, enters the password (hint shown).
5. Rare branches handled: email address + email code, or first/last name for a brand-new
   Telegram number.
6. Lands on the drive (web `/drive`, app Photos tab).

User stories:
- *As a user, I can sign in with my phone number and Telegram code so that I don't need a new password.*
- *As a user with 2FA, I am asked for my Telegram password and see my hint.*
- *As a user, if the server is waking up, I see "starting/connecting" instead of a hard error.*

### J2 — Upload files
- Web: drag-and-drop or "Choose files"; multiple files; each file shows queued → uploading →
  saved/failed; files > 2 GB are refused before upload; failed files stay for retry.
- App: Create tab → pick files (any type) → Upload; progress % per file.
- App: **Share to Pocket** from any Android app (share sheet, single or multiple files) → files
  land in the Create tab's upload queue (after sign-in if needed).
- Upload into the **open folder** (web folder view, app folder screen).

### J3 — Browse and find
- Web: All files / Photos / Videos / Documents views; masonry media tiles; document cards;
  keyboard shortcuts.
- App: **Photos** tab (timeline grouped by day: Today, Yesterday, dates), **Collections** tab
  (Photos, Videos, Documents, All files, plus Folders), **Search** by file name.

### J4 — Open, download, share, delete
- Open a photo/video in a viewer (web modal; app full-screen pager with swipe, pinch/double-tap
  zoom, swipe-down to close, filmstrip).
- Download (web: browser download; app: download then system share sheet).
- Delete (the app asks for confirmation; the web deletes immediately — gap) → removed from Telegram Saved Messages first, then marked deleted in
  the database.

### J5 — Organise with folders
- Create a folder (any name, 1–64 chars, case-insensitive unique per user).
- Open a folder, rename it, delete it (its files move back to "My Drive"; nothing is deleted in
  Telegram).
- Move a file into a folder or back to "no folder" (web Folder menu; app "Move to folder").
- Folders sync across web and app (same API, same database).

### J6 — Sign out
- Web Settings → Log out: ends this browser's Telegram session on the server and clears the cookie.
- App Settings → Log out: revokes this phone's device token and ends its Telegram session.

### J7 — Get the Android app
- Landing page "Download app" CTA → public `/download` page → APK from the latest GitHub release
  (`pocket-android.apk`) with numbered install steps; later updates arrive over the air.

---

## 3. Features and functional requirements

| ID | Feature | Requirement (as built) | Web | App |
|---|---|---|---|---|
| F1 | Telegram sign-in | TDLib authorization state machine: phone → code → password → email/emailCode → name; per browser/device session; "starting" while TDLib/worker boots | ✅ | ✅ |
| F2 | Upload | Raw-bytes upload, one file per request, max **2000 MiB**, name sanitised, sent to Saved Messages as a document; metadata row created only after Telegram confirms | ✅ multi-file queue, drag-drop, direct-to-API with signed ticket + same-origin fallback | ✅ multi-file queue with progress |
| F3 | Share to Pocket | Android share intent (`*/*`, single + multiple) → upload queue | — | ✅ Android only |
| F4 | List & sync | Listing re-reads recent Saved Messages history and reconciles DB rows (imports documents found in Saved Messages, marks rows deleted when the message is gone) | ✅ | ✅ |
| F5 | Views | All / Photos (image/*) / Videos (video/*) / Documents (everything else) | ✅ | ✅ (+ Photos timeline) |
| F6 | Preview | Images: Telegram-generated thumbnail when available (Upstash-cached metadata), otherwise the original; videos/images streamed with HTTP Range support | ✅ | ✅ (+ on-device video frame thumbnails) |
| F7 | Download | Streams the original from Telegram through the API | ✅ | ✅ via share sheet |
| F8 | Delete | (App: confirm) → delete Telegram message → mark row `DELETED` | ✅ | ✅ |
| F9 | Folders | Flat folders under the user's "My Drive" root; create / rename / delete / move files / upload into folder | ✅ | ✅ |
| F10 | Search | Client-side filter by file name | — | ✅ |
| F11 | Settings | Shows Telegram user id and root folder name; Log out | ✅ | ✅ |
| F12 | Device tokens | App gets a revocable `pkt_` token per install; server stores only its SHA-256 hash | — | ✅ |
| F13 | OTA updates | JS/asset updates via EAS Update on the `preview` channel; `runtimeVersion` = app version | — | ✅ |
| F14 | Android download page | Public `/download` with APK link (GitHub `releases/latest`) and install steps | ✅ | — |
| F15 | Keyboard shortcuts | `1–6` sections, `U` upload, `←/→` media, `Esc` close, `?` help | ✅ | — |
| F16 | Developer page | Credits/links (`/developer`) | ✅ | ✅ |
| F17 | Health / keep-alive | Public `GET/HEAD /health` and `/keepalive` for uptime monitors | API | API |

Functional rules:
- **FR1** A file is shown only when its status is not `DELETED`.
- **FR2** Every file/folder operation is scoped to the signed-in Telegram user (server-side).
- **FR3** Files > 2000 MiB are rejected client-side and server-side (`413 FILE_TOO_LARGE`).
- **FR4** Deleting a file deletes it from Telegram; deleting a folder never deletes files.
- **FR5** File names are sanitised server-side to `[A-Za-z0-9._-]` (≤ 120 chars, extension ≤ 12
  chars). **Known limitation:** other characters become `_`, so a fully non-Latin name (e.g. Hindi) becomes `file.<ext>`.
- **FR6** A user's "My Drive" root folder is created automatically at first sign-in.

---

## 4. Non-functional requirements

| Area | Requirement |
|---|---|
| Privacy | File bytes only in Telegram. DB stores metadata. Browser/app never receive the Telegram session, the TDLib encryption key or `TELEGRAM_API_HASH`. Server logs redact phone, code, password, email, api hash, tokens. |
| Security | Server-to-server auth with a shared `SESSION_SECRET` (constant-time compare). Web session id in an HttpOnly, SameSite=Lax, Secure (prod) cookie. Mobile device tokens are random 256-bit, stored hashed. Ownership checks in every query. |
| Cost | **Free tools only**: Render free web services, Vercel hobby, Supabase free Postgres, Upstash free Redis (optional), Expo/EAS free tier, GitHub Releases, cron-job.org / UptimeRobot free. |
| Availability | Best effort. Free Render instances sleep when idle → kept awake by an external pinger every ~5 min. Clients treat cold starts as "starting" and retry idempotent calls. |
| Durability | Files: as durable as Telegram. Metadata: Supabase Postgres. **Telegram logins are NOT durable**: the worker's disk is ephemeral, so any worker restart/redeploy signs every user out. |
| Performance | Upload limit 2000 MiB, upload deadline 6 h. Listing syncs ≤ 8 pages × 50 recent Saved Messages per call. App lists are virtualised; video thumbnails generated one at a time on device. |
| Compatibility | Web: modern evergreen browsers, responsive from ~360 px. App: Android 7+ (sideloaded APK). iOS code exists but is not distributed. |
| Accessibility | Visible focus rings, ARIA labels on icon buttons, `prefers-reduced-motion` respected on web, semantic roles on mobile (see DESIGN.md). |
| Maintainability | TypeScript everywhere, npm workspaces monorepo, unit tests per package, Conventional Commits, small PRs. |

---

## 5. Pages / screens

### Web (Next.js App Router, `apps/web`)
| Route | Access | Purpose |
|---|---|---|
| `/` | public | Landing page (hero, showcase, "Download app" CTA, sections nav) |
| `/login` | public | Telegram sign-in form (step by step) |
| `/download` | public | Android APK download + install steps + OTA note |
| `/developer` | public | Developer credits/links |
| `/drive` | signed in | Drive: views (`?view=photos|videos|documents`), folders (`?folder=<id>`), upload, file cards, media viewer |
| `/settings` | signed in | Telegram user id, root folder name, Log out |

`/drive` and `/settings` share the drive layout (sidebar + content); the layout redirects to
`/login` when the Telegram session is not ready.

### Android app (Expo Router, `apps/mobile`)
| Route | Purpose |
|---|---|
| `/` (index) | Boot: decides `/photos` (signed in) or `/login` |
| `/login` | Same sign-in steps as the web |
| `/(tabs)/photos` | Photo/video timeline grouped by day, upload + account buttons |
| `/(tabs)/collections` | Photos / Videos / Documents / All files covers + Folders list + New folder |
| `/(tabs)/create` | Upload panel (picker + share-to-Pocket queue) |
| `/collection/[view]` | Grid (photos/videos) or list (documents/all) |
| `/folder/[id]` | Folder contents, upload into folder, rename, delete |
| `/folder-name` | Create or rename a folder |
| `/move` | Move a file to a folder / My Drive |
| `/viewer` | Full-screen media pager (transparent modal) |
| `/search` | Filter all files by name |
| `/settings` | Telegram user, folder, Log out |
| `/developer` | Credits/links |

---

## 6. Roles and permissions

| Role | Who | Can |
|---|---|---|
| Anonymous visitor | Anyone | See landing, `/login`, `/download`, `/developer`; call `/health`, `/keepalive`; register a device (`POST /api/devices`) — which only yields a token bound to an empty, not-yet-signed-in session |
| Signed-in user | Anyone who completes Telegram sign-in on a browser/device | Full access to **their own** files and folders only (matched by Telegram user id) |
| Operator | Ayush | Render/Vercel/Supabase/EAS/GitHub consoles; holds secrets; approves dev→main releases |

There are no admin, sharing, or multi-user roles. Two devices signed into the **same** Telegram
account see the same library (same `User` row).

---

## 7. Data requirements

Stored (Postgres, see [DATABASE.md](DATABASE.md)):
- Telegram identity: Telegram user id, username, first/last name.
- File metadata: name, MIME type, size, status, Telegram chat/message/file/remote ids, thumbnail status and Telegram thumbnail file id, folder, timestamps.
- Folders: name, parent (root "My Drive" + user folders).
- Devices: token **hash**, worker session id, device name, platform, last seen, revoked at.
- Telegram session bookkeeping: server data directory path, auth state, last ready time.

Stored on the worker's disk (never in the DB, never sent to clients): TDLib databases per
session (`TDLIB_DATA_DIR/sessions/<sessionId>/…`), the TDLib encryption key.

Not stored: file bytes, phone numbers, Telegram codes/passwords, API hash in the DB.

---

## 8. Integrations

| Integration | Use |
|---|---|
| Telegram via **TDLib** (`tdl` + `prebuilt-tdlib`, TDLib 1.8.67) | Auth, Saved Messages history, upload/download/delete documents, thumbnails |
| PostgreSQL (Supabase in prod) via Prisma 6 | Metadata |
| Upstash Redis REST (optional) | Thumbnail metadata cache, lock and queue |
| Render | `pocket-api` (gateway) + `pocket-auth-worker` (worker) |
| Vercel | Web app |
| Expo EAS (Build + Update) | Android APK builds, OTA updates (`@ayush-jack/pocket`) |
| GitHub Releases | APK distribution (`releases/latest/download/pocket-android.apk`) |
| cron-job.org / UptimeRobot | Keep free Render services awake via `/keepalive` |

---

## 9. Loading, empty and error states

| Situation | Web | App |
|---|---|---|
| Worker cold start / TDLib starting | Login shows "Connecting to Telegram…"/API message and polls; gateway retries GETs 3× | Boot loader, login "starting" state, polling |
| API unreachable | "The drive API is temporarily unavailable. Retrying…" (prod) / "…not running. Start it with npm run dev." (local) | Same message (`API_UNAVAILABLE`) |
| Drive loading | Server-rendered (no spinner); media tiles pulse until loaded | Shimmer skeleton tiles, pull-to-refresh |
| Empty drive/view | "Nothing is in this view yet. Upload a file to keep it in your account." | "Nothing here yet." |
| Empty folder | "This folder is empty. Upload here, or move files in…" | "Empty. Upload here, or use "Move to folder"…" |
| No folders | "No folders yet. Create one to group files from any device." | "No folders yet. Create one to group files; it shows up on the web too." |
| Preview pending/failed | "Preparing preview…" / "Preview retrying…" badges | Placeholder icon |
| Upload failed | Per-file "Retry"; summary "Saved N of M…" | Per-file "Not saved — tap Upload to retry" |
| File > 2 GB | Alert + message listing refused files | Alert "Too large" |
| Signed out elsewhere / token revoked | Drive layout redirects to `/login` | `401 DEVICE_SIGNED_OUT` → token dropped → `/login` ("This device was signed out. Sign in again.") |
| Folder name taken | "A folder with that name already exists." | Same |

---

## 10. MVP scope, out-of-scope, success criteria

### In scope (built)
F1–F17 above, for **web + Android**.

### Out of scope / roadmap (NOT built — do not assume these exist)
- Push notifications.
- Change-feed / real-time sync (today: re-sync on list/refresh/focus).
- Chunked / resumable uploads (today: one request per file, restart on failure).
- Gallery auto-backup with hash-based dedupe.
- Offline cache / offline queue.
- iOS distribution and iOS share extension (`expo-share-intent` has `disableIOS: true`).
- Nested folders (schema has `parentId`, API/UI are flat).
- Devices list / revoke-other-devices UI (only "log out this device").
- Rate limiting on `POST /api/devices` (and generally).
- Persistent worker disk / fixed TDLib encryption key (paid Render disk) so logins survive redeploys.
- Sharing, public links, trash/restore, favourites, storage analytics, app-level E2E encryption,
  Telegram Premium 4 GB uploads, Play/App Store publishing.

### Success criteria
- A signed-in user can upload a file on the phone and see it on the web after refresh (and vice versa), including its folder.
- Uploads up to 2 GB succeed on a warm worker; files > 2 GB are refused before upload.
- No Telegram session data, encryption key or API hash ever reaches a browser or the app bundle.
- Free-tier only; no monthly cost.
- All PR checks green (see [AGENTS.md](../AGENTS.md)).

---

## 11. Assumptions

- **A1** Audience is personal/small-group; abuse controls (rate limits, quotas) are not required yet.
- **A2** Telegram treats Pocket as a normal client app; usage stays within Telegram API terms.
- **A3** Users accept re-signing in after a worker redeploy/restart until a persistent disk is bought.
- **A4** Android sideloading (APK) is acceptable distribution for now.
- **A5** Listing only the most recent ~400 Saved Messages is enough for current users (see Decisions D3).

## 12. Decisions needing Ayush's approval

| # | Decision | Options |
|---|---|---|
| D1 | Persistent worker disk (paid) or fixed `TDLIB_ENCRYPTION_KEY` + external session storage, so logins survive redeploys | (a) stay free and accept sign-outs; (b) Render paid disk; (c) other host |
| D2 | Should Pocket import **every** document already in Saved Messages (current behaviour) or only files uploaded through Pocket (original plan)? | keep / restrict |
| D3 | Sync window: only the latest 8×50 Saved Messages are read; rows for older files can be marked `DELETED` by the reconcile step when Saved Messages has more than ~400 messages; and if the first history page fails, `listFiles` returns an empty list and the reconcile step would mark every row `DELETED` (rows only, Telegram files are untouched). Rows marked `DELETED` are never re-imported by later syncs (their message ids are skipped) | raise/paginate fully / track by message id only / accept |
| D4 | Non-Latin characters are replaced with `_` by the sanitiser (an all-Hindi name becomes `file.<ext>`) | keep / allow Unicode names |
| D5 | Add rate limiting to `POST /api/devices` and auth routes | now / later |
| D6 | Store release (Play Store) vs APK sideload; final package id (`me.ayushsrivastava.pocket` is noted as a placeholder in the mobile README) | — |
| D7 | Legacy web JSON routes for the app (`/files`, `/files/[id]`) are unused since device tokens — keep or remove | keep / remove |
