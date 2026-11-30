# Pocket

Your Files. Your Space.

Pocket is a personal drive for one Telegram account. The files themselves stay in that account's Saved Messages. PostgreSQL stores only the file details: name, size, type, and status. The browser never sees the Telegram session or the API hash.

## What you can do

- Sign the Telegram account in once from the terminal.
- Open the web app and upload one file or many files.
- Browse All files, Photos, Videos, and Documents.
- Open a photo or video, then download or delete it.
- Files larger than 2 GB are stopped before the upload starts.

Photos and videos show in the card. The file name and Download appear when you open the item. Deleted files stay out of the lists.

## Project docs

- [AGENTS.md](AGENTS.md) — rules for AI coding agents (git, checks, security, releases). Read first.
- [docs/PRD.md](docs/PRD.md) — product requirements, screens, states, scope and roadmap.
- [docs/DESIGN.md](docs/DESIGN.md) — design tokens, components, layouts, accessibility.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — services, data flows, auth, env vars, deploys.
- [docs/DATABASE.md](docs/DATABASE.md) — schema, ER diagram, indexes, migrations.
- [docs/API.md](docs/API.md) — every endpoint with auth, shapes and error codes.
- [docs/00-complete-project-flow-and-guidelines.md](docs/00-complete-project-flow-and-guidelines.md) — original plan (historical).

## Requirements

- Node.js 22 or newer
- PostgreSQL
- A Telegram API ID and API hash from [my.telegram.org](https://my.telegram.org)
- Windows x64, macOS, or Linux

TDLib comes from `prebuilt-tdlib` (TDLib 1.8.67). The app uses the official JSON client (`tdl`). It does not use the Bot API and it does not speak MTProto itself.

## Setup

```powershell
cd "d:\Project\telegram drive"
copy .env.example .env
npm install
```

Fill `.env`:

- `TELEGRAM_API_ID` and `TELEGRAM_API_HASH`
- `DATABASE_URL` for your local PostgreSQL database
- `SESSION_SECRET` with at least 16 random characters
- `APP_URL=http://localhost:3000`
- `API_URL=http://localhost:4000`
- Optional thumbnail cache/queue (Upstash free tier):
  - `UPSTASH_REDIS_REST_URL`
  - `UPSTASH_REDIS_REST_TOKEN`
  - `THUMBNAIL_REDIS_ENABLED=true`
  - `THUMBNAIL_QUEUE_ENABLED=true`
  - `THUMBNAIL_LOCK_TTL_SEC=30`
  - `THUMBNAIL_META_TTL_SEC=3600`

Create the tables:

```powershell
npm run db:migrate
```

### Thumbnail rollout checklist

1. Deploy schema + app code first (safe fallback still serves original files).
2. Set Upstash env values and keep `THUMBNAIL_REDIS_ENABLED=true`.
3. Verify API logs contain `thumbnail.cache_hit`, `thumbnail.lock_acquired`, and `thumbnail.failed`.
4. If needed, disable quickly by setting `THUMBNAIL_REDIS_ENABLED=false` and redeploy.

## Run

Use two terminals.

```powershell
npm run dev
```

```powershell
npm run web
```

The API listens on port 4000. The site is [http://localhost:3000](http://localhost:3000).

The first time, authorize Telegram before the site can save files:

```powershell
npm run auth
```

The prompt asks for the phone number, the code Telegram sends, and the 2FA password if the account has one. When it reaches `authorizationStateReady`, the account is signed in. The session stays in `.tdlib-data/` on this computer. Do not commit that folder, `.env`, or the encryption key.

## Zero-logout deployment split (recommended)

To avoid Telegram sign-outs on normal pushes, run two Render services from the same repo:

1. **Auth worker (stateful)**  
   - `SERVICE_MODE=worker`
   - attach persistent disk for `TDLIB_DATA_DIR`
   - keep `autoDeploy` off or manual
2. **API gateway (stateless)**  
   - `SERVICE_MODE=gateway`
   - set `AUTH_WORKER_URL=https://<your-auth-worker-domain>`
   - can auto-deploy on each push

Both services must share the same `SESSION_SECRET`.  
Set `SESSION_SECRET` and auth env vars in one Render environment group and attach it to both services.

### Free-plan keep-awake (UptimeRobot)

Render free workers sleep after ~15 minutes idle. Ping the **auth worker** so the process (and in-memory TDLib clients) stay warm:

1. Create a monitor at [UptimeRobot](https://uptimerobot.com/)
2. **Monitor type:** HTTP(S)
3. **URL:** `https://pocket-auth-worker.onrender.com/keepalive`  
   (or `/health` — both work)
4. **Method:** GET
5. **Interval:** every 5 minutes
6. **Expected:** HTTP `200` and body containing `"ok":true`

Do **not** set auto-deploy on the auth worker. Normal `pocket-api` / web pushes must not restart it.

**Limit (free disk):** a real Render restart/redeploy still wipes ephemeral TDLib files. Keep-alive prevents idle spin-down; it does not survive a full instance recreate without a paid disk.

## Use the app

1. Open Pocket in the browser.
2. Choose one or more files. Each chosen file stays in the list, even if you open the picker again.
3. Press Upload. Files are saved one after another.
4. Open Photos, Videos, or Documents from the sidebar.
5. Click a photo or video to see the name and Download.
6. Delete removes it from Telegram first, then from the list.

Keyboard shortcuts are listed with `?`.

| Key | Action |
| --- | --- |
| 1–4 | All files, Photos, Videos, Documents |
| 5 | Settings |
| 6 | Developer |
| U | Choose files |
| Left / Right | Previous or next open photo |
| Esc | Close the open item or the shortcut list |

## Developer

Pocket is built by Ayush Srivastava.

- GitHub: [github.com/Ayush-Jack](https://github.com/Ayush-Jack)
- LinkedIn: [linkedin.com/in/ayush-srivastava0110](https://www.linkedin.com/in/ayush-srivastava0110/)
- Portfolio: [ayushsrivastava.me](https://www.ayushsrivastava.me/)

The same page is in the app at [http://localhost:3000/developer](http://localhost:3000/developer).
