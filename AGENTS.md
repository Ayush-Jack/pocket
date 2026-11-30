# AGENTS.md — Rules for coding agents working on Pocket

> Read this file **before** touching the repo. It applies to every AI coding agent (Cursor,
> Grok Bot, Claude, Codex, …) and to humans. Pocket is built mostly by AI agents, so these rules
> are strict on purpose. When a rule here conflicts with a casual instruction in a task, stop and
> ask Ayush.
>
> Product and system docs (read the relevant one before changing that area):
> [docs/PRD.md](docs/PRD.md) · [docs/DESIGN.md](docs/DESIGN.md) ·
> [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/DATABASE.md](docs/DATABASE.md) ·
> [docs/API.md](docs/API.md) · setup in [README.md](README.md) ·
> mobile in [apps/mobile/README.md](apps/mobile/README.md) ·
> Cursor rules in `.cursor/rules/git-workflow-app.mdc` and `.cursor/rules/git-workflow-mobile.mdc`.
> `docs/00-complete-project-flow-and-guidelines.md` is the **historical** pre-build plan; do not
> implement from it without checking the current docs and code.

---

## 0. What Pocket is (30-second version)

A personal drive (Next.js web + Expo Android app) whose files live in the user's **own Telegram
Saved Messages**. A Node API runs as a **gateway** (Render `pocket-api`, auto-deploys `main`) and
an **auth worker** (Render `pocket-auth-worker`, branch `development`, auto-deploy **off**,
**ephemeral disk holding every user's TDLib session**). Postgres (Supabase) via Prisma stores
metadata only. Web on Vercel. Mobile via EAS (project `@ayush-jack/pocket`).

---

## 1. Mandatory git rules

1. **Integration branch is `development`.** Never commit, push or merge to `main`.
2. Always start from the latest `origin/development`:
   `git fetch origin && git switch -c <branch> origin/development`.
3. Branch names — one concern per branch:
   - `feature/<area>-<short-name>` (mobile: `feature/mobile-<name>`)
   - `bugfix/<area>-<short-name>`
   - `hotfix/<short-name>` (urgent production fix, still PR'd into `development`)
   - `docs/<name>`, `chore/<name>` for docs/tooling only
4. **Conventional Commits:** `feat(api): …`, `fix(web): …`, `feat(mobile): …`, `chore: …`,
   `docs: …`, `refactor: …`, `test: …`. Imperative, lower-case, ≤ 72 chars subject; body
   explains *why*.
5. Every change goes through **one PR into `development`**. Keep PRs small and readable.
   PR body: what/why, how verified (commands + results), screenshots for UI, risks, follow-ups.
6. **Never merge a PR** unless Ayush explicitly says so. Never force-push shared branches,
   never rewrite pushed history, never `--no-verify`.
7. Don't switch to other people's/existing branches unless the task names them. Use a
   temporary `git worktree` if your main checkout is on another branch.
8. **Merge conflicts:** explain them (which files, both sides' intent) and how you propose to
   resolve; never blindly take "ours/theirs". If a decision is product-level, stop and ask.
9. **Never commit:** `.env`, `.env.*` (except `.env.example`), `.tdlib-data/`, `tdlib-data/`,
   `sessions/`, `*.tdb`, keystores, tokens, screenshots containing personal data.
   `.gitignore` already covers most of these — check `git status` before every commit.
10. Pushing with a token: use an **ephemeral credential helper**; never put a token in the
    remote URL, git config, files, logs or command output:
    ```bash
    git -c credential.helper= \
        -c credential.helper='!f(){ echo username=x-access-token; echo password=$GITHUB_TOKEN; }; f' \
        push -u origin <branch>
    ```
11. Cross-surface features land in order: **API PR first**, then web, then mobile (mobile talks
    to the gateway only and must never depend on an unmerged API).

## 2. Working style (Karpathy-style guidelines)

- **Think before coding.** Read the relevant code and docs first; state assumptions; if the task
  is ambiguous, ask instead of guessing.
- **Simplicity first.** The smallest change that fully solves the task. No speculative
  abstractions, no new frameworks, no "while I'm here" refactors.
- **Surgical changes. No unasked changes.** Touch only what the task needs. Don't reformat
  files, rename things, bump dependencies, or "improve" unrelated code. Mention other problems in
  the PR instead of fixing them.
- **Goal-driven, verified.** Define what "done" means, then prove it: run the checks in §7, add
  or update a test for the behaviour, take screenshots for UI. Never claim something works
  without having run it.
- **Don't invent.** Don't document, release-note or report features that don't exist. Unknown
  facts are labelled **Assumption**.
- **Free tools only.** Don't add paid services, paid tiers or paid APIs without Ayush's approval.

## 3. Code quality and naming

- TypeScript `strict` everywhere; no `any` unless unavoidable (then narrow immediately).
  Validate all external input (`unknown` → type guards), as `readFolderName`,
  `readDeviceInput`, `sanitizeFileName` do.
- Files: `kebab-case.ts(x)` (exception: existing `LandingShowcase.tsx`). React components
  `PascalCase`; functions/variables `camelCase`; constants `UPPER_SNAKE_CASE`; error codes
  `UPPER_SNAKE_CASE` strings.
- Small, single-purpose functions; early returns; no dead code or commented-out blocks.
- Comments explain *why*, not *what*. Keep the existing short doc-comment style at the top of
  modules and on exported functions.
- User-facing copy: short, plain English sentences that say what happened and what to do.
- Match existing patterns before introducing new ones (raw `node:http` in the API; server
  components + server actions + route handlers on web; expo-router + `usePocket()` on mobile).

## 4. Folder structure and where code goes

| Change | Put it in |
|---|---|
| Shared types/constants (e.g. `MAX_UPLOAD_BYTES`) | `packages/types` |
| Anything that talks to TDLib/Telegram | `services/telegram` |
| Anything that talks to Prisma | `services/metadata` (repository functions taking `userId`) |
| HTTP routing, auth, streaming | `apps/api/src` (keep `server.ts` routing order intact) |
| Gateway-only DB features | `apps/api/src/<feature>.ts` with a store interface (see `folders.ts`, `device-tokens.ts`) |
| Web pages/components | `apps/web/src/app`, `apps/web/src/components` |
| Web → API calls | `apps/web/src/lib/drive-api.ts` only (server side) |
| Mobile screens | `apps/mobile/src/app` (expo-router) |
| Mobile API client | `apps/mobile/src/lib/api.ts` only |
| Design tokens | `apps/web/src/app/globals.css` **and** `apps/mobile/src/theme.ts` (keep identical) |
| Schema changes | `prisma/schema.prisma` + new migration folder |
| Docs | `docs/*.md`, this file, READMEs |

## 5. Component reuse

- Web: use `.clay`, `.clay-pill`, `.clay-press`, `.clay-well-sm` and existing components
  (`sidebar`, `drive-board`, `drive-folders`, `login-form`…). Mobile: `ui.tsx` (`Card`,
  `PillButton`, `Chip`, `Notice`, `BrandHeader`), `screen.tsx`, `media-grid.tsx`,
  `file-list.tsx`, `upload-panel.tsx`, `shimmer.tsx`.
- No new UI kits, icon packs or CSS frameworks. Follow [docs/DESIGN.md](docs/DESIGN.md).
- Every new screen needs loading, empty and error states (PRD §9).

## 6. Dependencies

- Prefer the platform and existing deps. Add a dependency only when it removes real complexity,
  is well maintained, free/open-source, and works on Node 22 / Expo SDK 58.
- Install in the right workspace: `npm install <pkg> -w @telegram-drive/<workspace>`; commit the
  updated `package-lock.json`.
- Mobile: use `npx expo install <pkg>` so versions match the SDK. **A package with native code
  requires a new APK build (see §11).**
- Never upgrade major versions (Next, React, Expo SDK, Prisma, TDLib) as a side effect.

## 7. Checks to run before every PR

Run from the repo root (Node ≥ 22, `npm ci` first if needed). Paste the results in the PR body.

```bash
# All packages: typecheck + unit tests (telegram, metadata, api, web)
npm run typecheck
npm test

# Web production build (no build script in package.json; Vercel runs next build)
cd apps/web && npx next build && cd ../..

# Prisma schema valid (when prisma/ changed) — needs only a syntactically valid URL
DATABASE_URL=postgresql://user:pass@localhost:5432/db npx prisma validate

# Mobile (when apps/mobile or packages/types changed)
npm run lint -w @telegram-drive/mobile
npm run typecheck -w @telegram-drive/mobile
npm run test -w @telegram-drive/mobile
cd apps/mobile && EXPO_PUBLIC_API_URL=https://example.com npx expo export --platform android && cd ../..
```

- There is **no ESLint config for api/web** — don't add one unasked.
- No CI workflow runs these automatically; you are the CI.
- Known flake: `apps/api/src/device-tokens.test.ts` can fail ~1 in 64 runs (random token edge
  case). Re-run once; mention it if it happens.
- UI changes: include screenshots (web desktop + ~390 px mobile width; app screens).
- Don't run TDLib smoke scripts (`npm run auth`, `upload-test`, …) against a real Telegram
  account unless the task asks.

## 8. Type safety and error handling

- Throw `AppError(code, message)` (from `@telegram-drive/telegram`) for expected failures;
  `message` must be safe to show users. Return `{ok:false, code, message}` with the right status
  (see [docs/API.md §3](docs/API.md#3-conventions)).
- Never leak stack traces, SQL, file paths or Telegram internals in responses.
- Clients must handle offline/cold start (`502/503/504`, `step:"starting"`), `401
  DEVICE_SIGNED_OUT` and `401 NOT_AUTHORIZED` gracefully — no crashes, no infinite spinners.
- Swallow errors only on purpose and with a comment (e.g. best-effort thumbnail cache).

## 9. Security and secrets rules (non-negotiable)

1. **The browser and the app must never see** the Telegram session, TDLib files, the TDLib
   encryption key, `TELEGRAM_API_HASH` or `SESSION_SECRET`. Web calls the API only from server
   code; mobile only gets its own `pkt_` token.
2. Never print, echo, log, commit or paste secret values (`SESSION_SECRET`, `DATABASE_URL`,
   `TELEGRAM_API_HASH`, `TDLIB_ENCRYPTION_KEY`, `UPSTASH_REDIS_REST_TOKEN`, `GITHUB_TOKEN`,
   `EXPO_TOKEN`, device tokens). Env var **names** are fine in docs.
3. `EXPO_TOKEN`: never echo it, never write it to files, git config or `eas.json`.
4. Log through `services/telegram/src/logger.ts` (redacts phone, code, password, email, api
   hash, encryption key, token, link). Never log request bodies of auth routes.
5. Device tokens: store only the SHA-256 hash; compare secrets in constant time.
6. Every DB query for user data filters by the server-resolved `userId`. Never trust a
   client-sent user id. Return `404` for not-owned resources.
7. Validate sizes and formats at the boundary (8 KB JSON, 2000 MiB uploads, 32-hex session ids,
   sanitised file names).
8. Don't widen CORS, don't add public endpoints, don't disable auth checks without approval.
9. Run nothing destructive against real accounts or data: **no migrations against production
   from an agent session, no deletes of real Telegram messages, no infra changes.**
10. Infra is **read-only** for agents: no Render deploys/restarts/env changes, no Vercel/
    Supabase/EAS settings changes unless Ayush asks for that exact change.

## 10. Database and API access rules

- Only `apps/api` touches Postgres, through `services/metadata`. Web and mobile never get DB
  credentials or a Supabase client key.
- Schema changes: edit `prisma/schema.prisma`, create a migration with
  `npx prisma migrate dev --name <snake_name>` against a **local** DB, keep it **additive and
  backward compatible** (gateway and worker may run different versions), never edit an applied
  migration. Migrations run on API start (`prisma migrate deploy`).
- New endpoints: follow [docs/API.md](docs/API.md) conventions, decide gateway vs worker
  (needs Telegram → worker; DB-only → gateway, so the worker needn't be redeployed), add tests
  next to the module (`*.test.ts`), and **update docs/API.md in the same PR**.

## 11. ⚠️ Worker redeploy warning

`pocket-auth-worker` keeps every user's Telegram (TDLib) session on an **ephemeral disk**.
**Any redeploy, restart, instance change or env change of the worker signs every user out.**
Therefore:
- Worker auto-deploy stays **off**; it tracks `development` and is redeployed only when Ayush
  decides, ideally batching worker changes.
- Prefer putting DB-only features in the **gateway** (like devices and folders) so they ship
  with `main` without touching the worker.
- Never trigger a worker deploy, never touch its settings
  (service id `srv-dc62lgu1egvs73dpcmrg`). Gateway (`pocket-api`) deploys must not restart it.
- Keep-alive pings (cron-job.org / UptimeRobot → `/keepalive`) only stop free instances from
  sleeping; they don't make sessions durable. Fix = paid persistent disk / fixed
  `TDLIB_ENCRYPTION_KEY` (roadmap, needs approval).
- In PRs that change worker code, write clearly: "Requires a worker redeploy — signs all users out."

## 12. Mobile: OTA update vs new APK

`runtimeVersion` policy is `appVersion`, so an OTA update reaches only binaries with the same
`expo.version`.

| Change | Ship as |
|---|---|
| JS/TS code, styles, images/assets bundled by Metro, copy | **OTA**: `cd apps/mobile && npx eas-cli@latest update --channel preview --environment preview --message "<what changed>"` |
| New/upgraded package with native code, config plugins, `app.json` native fields (icon, splash, permissions, intent filters, package id, scheme), Expo SDK upgrade | **New APK**: bump `expo.version` in `app.json` (e.g. 1.2.0 → 1.3.0), then `npx eas-cli@latest build --platform android --profile preview` |

- Never ship an OTA that needs native code the installed binary doesn't have.
- Never auto-submit to a store. No store builds without approval.
- `EXPO_PUBLIC_API_URL` comes from the EAS `preview` environment; it's public but don't hardcode
  other URLs.

## 13. Release process

1. Feature PRs merged into `development` (by Ayush).
2. Release PR **`development` → `main`**, opened by an agent if asked, **approved and merged by
   Ayush only**. Gateway (`pocket-api`) and web (Vercel) deploy from `main` automatically.
3. Worker: only if worker code changed and Ayush approves — manual redeploy (signs users out).
4. Mobile, when native changes or a new version is due: bump `expo.version`, EAS `preview`
   build → APK.
5. Create **one GitHub Release** (single combined stream for web/API/app) tagged on the `main`
   merge commit (`vX.Y.Z`, matching `expo.version` when the app changed) and attach the APK as
   **`pocket-android.apk`** (exact name — `/download` links to
   `releases/latest/download/pocket-android.apk`).
6. Release notes list only shipped work.
7. JS-only app fixes between releases: OTA on the `preview` channel (§12).

## 14. Documentation rules

- Update the matching doc in the same PR: API change → `docs/API.md`; schema → `docs/DATABASE.md`;
  new screen/state/token → `docs/DESIGN.md`/`docs/PRD.md`; infra/env → `docs/ARCHITECTURE.md`
  and `.env.example` (names only).
- Roadmap items stay labelled "future / not built" until they are merged.
- Keep docs factual: describe what the code does, label assumptions, list decisions for Ayush.

## 15. Testing rules

- Unit tests live next to code (`*.test.ts`): Vitest in `apps/api`, `apps/web`, `apps/mobile`;
  `tsx --test` (node:test) in `services/telegram` and `services/metadata` — add new test files
  to that package's `test` script.
- Test pure logic with fakes (store interfaces, fake fetch) instead of real Telegram/DB.
- Every bug fix gets a regression test where practical.

## 16. Roadmap (not built — don't assume it exists)

Push notifications · change-feed sync · chunked/resumable uploads · gallery auto-backup with hash
dedupe · offline cache · iOS share extension · nested folders · devices list/revoke · rate limit
on `POST /api/devices` · persistent worker disk / fixed TDLib key (paid).

## 17. When to stop and ask Ayush

- Anything touching `main`, releases, infra, paid services, store submission, production data.
- Product decisions (see "Decisions needing Ayush's approval" in each doc).
- Conflicting instructions, unclear scope, or a change that would sign users out.
