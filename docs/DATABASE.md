# Pocket — Database

> **Status:** Describes the schema **as built**: `prisma/schema.prisma` and the four migrations in
> `prisma/migrations/` on `development` (2026-11-30). Queries referenced below are in
> `services/metadata/src/repository.ts` and `apps/api/src/*.ts`.
> Related: [ARCHITECTURE.md](ARCHITECTURE.md) · [API.md](API.md) · [PRD.md](PRD.md).

**Golden rule:** the database stores **metadata only**. File bytes live in the user's Telegram
Saved Messages. `buildFileReference` (`services/metadata`) throws if a record contains
content-like keys (`bytes`, `content`, `binary`, `payload`, `buffer`), so file contents can never be written to Postgres.

---

## 1. Technology

| Item | Value |
|---|---|
| Engine | PostgreSQL (production: **Supabase** free tier; local: any Postgres 14+) |
| ORM / migrations | **Prisma 6.19** (`prisma-client-js`), `prisma migrate deploy` |
| Connection | `DATABASE_URL` (env var; never committed) |
| Who connects | Only the API process (gateway: `Device`, `Folder`, `File` moves; worker: everything else). Web and mobile never connect directly. |
| IDs | `cuid()` strings |
| Time | `TIMESTAMP(3)` (UTC), `createdAt @default(now())`, `updatedAt @updatedAt` |

## 2. Tables and columns

### `User` — one row per Telegram account that signed in
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | text (cuid) | no | PK |
| `telegramUserId` | text | no | **Unique.** Telegram numeric id as string; the identity key |
| `username` | text | yes | Telegram @username |
| `firstName` | text | no | |
| `lastName` | text | yes | |
| `createdAt`, `updatedAt` | timestamp | no | |

### `TelegramSession` — bookkeeping for the server-side TDLib session (one per user)
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | text | no | PK |
| `userId` | text | no | **Unique**, FK → `User.id` (cascade) |
| `dataDirectory` | text | no | Server path of the TDLib session dir (`…/sessions/<sessionId>`) — a path, not session data |
| `authState` | text | no | Written as `authorizationStateReady` |
| `lastReadyAt` | timestamp | yes | |
| `createdAt`, `updatedAt` | timestamp | no | |

Written once by `saveSignedInAccount` at a user's first sign-in; later sign-ins from other
browsers/devices find the existing account and do not update it (one row per user even though a
user can have many live sessions).

### `Folder` — root "My Drive" + user folders
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | text | no | PK |
| `userId` | text | no | FK → `User.id` (cascade) |
| `parentId` | text | yes | FK → `Folder.id` (cascade). `NULL` = the root "My Drive"; user folders have `parentId = root.id` |
| `name` | text | no | Root is `My Drive`; user folders 1–64 chars, trimmed, single spaces, no control chars |
| `createdAt`, `updatedAt` | timestamp | no | |
| | | | **Unique** `(userId, parentId, name)` |

### `File` — one row per document in Saved Messages that Pocket knows
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | text | no | PK (used in URLs `/api/files/:id`) |
| `userId` | text | no | FK → `User.id` (cascade) |
| `folderId` | text | yes | FK → `Folder.id` (**SetNull** on folder delete). Uploads/sync set the root folder id |
| `name` | text | no | Sanitised name (`[A-Za-z0-9._-]`, ≤ 120) |
| `mimeType` | text | no | From extension map (`mimeTypeFor`) |
| `size` | **bigint** | no | Bytes (exposed as number in JSON) |
| `telegramChatId` | text | no | Saved Messages chat id |
| `telegramMessageId` | text | no | Message id (used to download/delete) |
| `telegramFileId` | text | no | TDLib local file id (session-specific) |
| `telegramRemoteId` | text | yes | Persistent remote file id |
| `status` | enum `FileStatus` | no | `PENDING`, `UPLOADING`, `UPLOADED`, `FAILED`, `DELETING`, `DELETED` — **in practice only `UPLOADED` and `DELETED` are written** |
| `thumbnailStatus` | enum `ThumbnailStatus` | no | default `PENDING`; `READY`, `FAILED`, `MISSING` |
| `thumbnailFileId` | text | yes | TDLib file id of Telegram's thumbnail |
| `thumbnailMimeType` | text | yes | |
| `thumbnailError` | text | yes | ≤ 120 chars |
| `thumbnailUpdatedAt` | timestamp | yes | |
| `createdAt`, `updatedAt` | timestamp | no | `createdAt` = upload/import time; drives timeline grouping |
| | | | **Index** `(userId, folderId)` |

### `UploadJob`
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | text | no | PK |
| `fileId` | text | no | FK → `File.id` (cascade) |
| `userId` | text | no | FK → `User.id` (cascade) |
| `state` | text | no | Currently always `UPLOADED` (created together with the file) |
| `errorCode` | text | yes | unused |
| `progress` | int | no | default 0 |
| `createdAt`, `updatedAt` | timestamp | no | |

### `DownloadJob` — **unused** (same shape as `UploadJob`; no code writes it)
### `SyncState` — **unused** (`userId` unique, `lastSyncedAt`, `lastErrorCode`, `cursor`; reserved for change-feed sync)

### `UserProfile` — the name and avatar a user picked in Pocket (0 or 1 per user)
| Column | Type | Null | Notes |
|---|---|---|---|
| `userId` | text | no | PK and FK → `User.id` |
| `displayName` | text | yes | 1–40 chars; `null` = show the Telegram name |
| `avatarEmoji` | text | yes | One emoji; `null` when a photo is set |
| `avatarImage` | bytea | yes | Square JPEG, 256×256, ≤ 100 KB, metadata stripped (made by the API) |
| `avatarMimeType` | text | yes | `image/jpeg` when `avatarImage` is set |
| `updatedAt` | timestamp | no | Clients use it (as `avatarVersion`) to refresh a cached photo |

A separate table so ordinary `User` queries never load the photo bytes. Photos live in Postgres
because they are tiny after resizing and this needs no extra (paid) storage service.

### `Device` — one row per mobile app install
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | text | no | PK |
| `tokenHash` | text | no | **Unique.** SHA-256 hex of the `pkt_` token — the token itself is never stored |
| `sessionId` | text | no | **Unique.** 32-hex worker TDLib session id this device uses |
| `name` | text | no | 1–64 chars from the app (device model) |
| `platform` | text | no | `ios` \| `android` |
| `createdAt` | timestamp | no | |
| `lastSeenAt` | timestamp | yes | Touched at most every 5 minutes |
| `revokedAt` | timestamp | yes | Set on sign-out; revoked tokens get `401 DEVICE_SIGNED_OUT` |

**No `userId`**: a device is linked to a Telegram user only indirectly (via its worker session).

## 3. Primary and foreign keys

| FK | References | On delete |
|---|---|---|
| `TelegramSession.userId` | `User.id` | Cascade |
| `Folder.userId` | `User.id` | Cascade |
| `Folder.parentId` | `Folder.id` | Cascade |
| `File.userId` | `User.id` | Cascade |
| `File.folderId` | `Folder.id` | SetNull |
| `UploadJob.fileId` / `.userId` | `File.id` / `User.id` | Cascade |
| `DownloadJob.fileId` / `.userId` | `File.id` / `User.id` | Cascade |
| `SyncState.userId` | `User.id` | Cascade |
| `UserProfile.userId` | `User.id` | Cascade |

## 4. Relationships (ER diagram)

```mermaid
erDiagram
  User ||--o| TelegramSession : "has (0..1)"
  User ||--o{ Folder : owns
  User ||--o{ File : owns
  User ||--o{ UploadJob : has
  User ||--o{ DownloadJob : "has (unused)"
  User ||--o| SyncState : "has (unused)"
  User ||--o| UserProfile : "has (0..1)"
  Folder ||--o{ Folder : "parent of"
  Folder |o--o{ File : contains
  File ||--o{ UploadJob : "uploaded by"
  File ||--o{ DownloadJob : "downloaded by"

  User {
    string id PK
    string telegramUserId UK
    string username
    string firstName
    string lastName
  }
  UserProfile {
    string userId PK,FK
    string displayName
    string avatarEmoji
    bytes avatarImage
  }
  TelegramSession {
    string id PK
    string userId FK,UK
    string dataDirectory
    string authState
    datetime lastReadyAt
  }
  Folder {
    string id PK
    string userId FK
    string parentId FK
    string name
  }
  File {
    string id PK
    string userId FK
    string folderId FK
    string name
    string mimeType
    bigint size
    string telegramChatId
    string telegramMessageId
    string telegramFileId
    string telegramRemoteId
    FileStatus status
    ThumbnailStatus thumbnailStatus
    string thumbnailFileId
  }
  UploadJob {
    string id PK
    string fileId FK
    string userId FK
    string state
    int progress
  }
  DownloadJob {
    string id PK
    string fileId FK
    string userId FK
    string state
  }
  SyncState {
    string id PK
    string userId FK,UK
    string cursor
    datetime lastSyncedAt
  }
  Device {
    string id PK
    string tokenHash UK
    string sessionId UK
    string name
    string platform
    datetime lastSeenAt
    datetime revokedAt
  }
```
`Device` stands alone (no foreign keys).

## 5. Constraints and validation

| Rule | Where enforced |
|---|---|
| One `User` per Telegram account | DB unique `telegramUserId` |
| One `TelegramSession` per user | DB unique `userId` |
| Folder name unique per parent | DB unique `(userId, parentId, name)` — **case-sensitive**; the API also pre-checks case-insensitively (`findUserFolderByName`, `mode: 'insensitive'`) and maps `P2002` to `409 FOLDER_EXISTS` |
| Exactly one root "My Drive" per user | **App only** (`findFirst` then `create`). Postgres treats `NULL` parentIds as distinct, so the unique index does not protect the root; a race could create two roots |
| Folders are flat | App only: create/rename/delete/move only accept folders with `parentId = root.id` |
| Folder name 1–64, no control chars | API (`readFolderName`) |
| File name charset/length | API (`sanitizeFileName`) |
| File size ≤ 2000 MiB | API (`MAX_UPLOAD_BYTES`) |
| Token hash / session id unique | DB unique |
| Device name 1–64, platform ios/android | API (`device-tokens.ts`) |
| Display name 1–40, one emoji, photo type/size, emoji xor photo | API (`profile.ts`, `avatar-image.ts`, repository) |
| No file contents in DB | `buildFileReference` guard |

## 6. Indexes (and the queries they serve)

| Index | Serves |
|---|---|
| `User_telegramUserId_key` (unique) | `getAccount` by Telegram id on every authenticated worker request |
| `TelegramSession_userId_key` (unique) | upsert at sign-in |
| `Folder_userId_parentId_name_key` (unique) | root lookup `(userId, parentId NULL, name)`, folder list `(userId, parentId=root)` |
| `File_userId_folderId_idx` | `listFolderFiles`, folder file counts (`_count` per folder), `deleteUserFolder` move-to-root |
| `Device_tokenHash_key` (unique) | token lookup on every mobile request |
| `Device_sessionId_key` (unique) | uniqueness of session per device |
| `SyncState_userId_key` (unique) | (unused table) |

Query patterns **without** a dedicated index (fine at current scale, revisit when large):
- `listFiles`: `WHERE userId = ? AND status <> 'DELETED' ORDER BY createdAt DESC` — partly served
  by the `(userId, folderId)` index prefix. Future: `(userId, status, createdAt)`.
- Sync reads all of a user's rows (`WHERE userId ORDER BY createdAt DESC`).
- `getFileForUser`: `WHERE id = ? AND userId = ?` — PK.

## 7. Data ownership and authorization

- Every repository function takes `userId` and includes it in `WHERE` (files, folders, moves,
  thumbnails). There is no query by bare `id` for user data.
- `userId` comes from the server, never from the client: worker → `getCurrentUser()` from
  TDLib → `User` by `telegramUserId`; gateway folders and profile → worker `GET /api/me`.
- Moves update only rows matching `id IN (...) AND userId AND status <> 'DELETED'`, and the
  target folder must pass `userOwnsFolder`.

## 8. Row-level security (RLS)

Enabled on all public application tables (`User`, `TelegramSession`, `Folder`, `File`,
`UploadJob`, `DownloadJob`, `SyncState`, `Device`, `UserProfile`, `_prisma_migrations`), with no `FORCE`
and no policies. The API and worker connect as the table owner, which bypasses RLS unless
`FORCE ROW LEVEL SECURITY` is set, so backend access is unchanged. The Supabase `anon` and
`authenticated` roles (Data API) are denied by default. Migration:
`20261130114800_enable_rls` (`UserProfile`: `20261130120000_add_user_profile`). `ALTER TABLE ... ENABLE` is idempotent, so a later
`prisma migrate deploy` is harmless. Policies would still be required if a client-side
Supabase key were ever added to web/mobile.

## 9. Sensitive data

| Data | Sensitivity | Handling |
|---|---|---|
| Telegram identity (user id, username, names) | Personal | Stored; needed for display/ownership |
| File names, sizes, MIME types | Personal | Stored |
| Telegram ids (chat/message/file/remote) | Internal | Stored; never returned in public file JSON (`PublicFile` omits them) |
| Device token | Secret | **Only SHA-256 hash stored** |
| TDLib session, encryption key, API hash, phone, codes, passwords | Secret | **Never stored in the DB** (TDLib files on worker disk; env vars) |
| `TelegramSession.dataDirectory` | Internal | Server path only |

## 10. Migration and seed strategy

- Migrations: `prisma/migrations/<UTC timestamp>_<snake_name>/migration.sql`, created with
  `npx prisma migrate dev --name <name>` **against a local/dev database only**.
- History: `20261009045000_init` → `20261129131000_add_thumbnail_fields` →
  `20261130040000_add_devices` → `20261130093000_add_file_folder_index` → `20261130114800_enable_rls`.
- Applied automatically on API start (`npm run start:api` = `prisma migrate deploy && …`) and
  manually with `npm run db:migrate`.
- Rules: **additive and backward compatible** (gateway on `main` and worker on `development` can
  run different code against the same DB); never edit an applied migration; never run
  migrations against production from an agent session; prefer `IF NOT EXISTS` for indexes.
- Seed: **none.** Data is created at first sign-in (`User`, `TelegramSession`, root folder) and by
  sync/upload. Local smoke helpers: `npm run db:test`, `scripts/ensure-database.mjs` (Windows
  local Postgres helper).

## 11. Known data issues

1. **Fixed (bugfix/sync-window):** sync used to mark files outside the newest 400 messages, or
   all files after a failed history request, as `DELETED`, and never re-imported them. Now rows
   are marked `DELETED` only after a complete scan, failed pages abort the reconcile, and rows
   whose message reappears are restored. Rows already wrongly deleted in production are restored
   automatically by the next sync that sees their message (see the PR for a one-off repair).
2. `DownloadJob` and `SyncState` are unused; `UploadJob` only records finished uploads.
3. `FileStatus` values `PENDING/UPLOADING/FAILED/DELETING` are never written.
4. Root folder uniqueness is not DB-enforced (see §5).
5. `Device` is not linked to `User` → no per-user device list/revoke yet.
6. `TelegramSession` reflects the first sign-in only.
7. `telegramFileId` is a TDLib *local* id specific to one session; downloads use message id /
   remote id, which is correct across sessions.

## 12. Backup and recovery

- **Assumption:** relies on Supabase's built-in backups for the free tier (daily, limited
  retention; no point-in-time recovery on free). No custom backup job exists.
- Recovery of metadata is partly possible from Telegram: after a DB loss, signing in and listing
  re-imports the latest ~400 Saved Messages documents into "My Drive" (folders are lost).
- File bytes are safe in Telegram regardless of DB state.
- TDLib sessions are not backed up (ephemeral worker disk) — users simply sign in again.
- Recommended (not done): periodic `pg_dump` to a free private location before risky migrations.

## Decisions needing Ayush's approval

| # | Decision |
|---|---|
| D-DB1 | Fix the sync window / empty-list risk (§11.1): paginate full history, or never mark deleted unless a message id is explicitly gone |
| D-DB2 | Drop `DownloadJob`/`SyncState` or keep them for the change-feed roadmap |
| D-DB3 | Add `Device.userId` (nullable, set at sign-in) to enable a devices list/revoke |
| D-DB4 | Done: RLS enabled without policies (backend owner bypass; Data API denied). Add policies only if a client-side Supabase key is introduced |
| D-DB5 | Enforce one root folder per user (partial unique index `WHERE parentId IS NULL`) |
| D-DB6 | Case-insensitive folder uniqueness in the DB (`lower(name)` unique index) |
