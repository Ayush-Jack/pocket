# Pocket mobile (Android + iOS)

Expo (React Native, TypeScript) app for Pocket. It uses the same backend, database and
Telegram storage as the web app, so a file uploaded on the phone shows up on the web and
the other way round.

## How it talks to Pocket

```
phone ──(pocket_session cookie)──> Pocket web URL (EXPO_PUBLIC_API_URL)
                                     └─ adds SESSION_SECRET server-side ─> API gateway ─> auth worker
phone ──(signed upload ticket)────────────────────────────────────────> API gateway /api/files
```

- `EXPO_PUBLIC_API_URL` is the public Pocket URL (the web origin). The web server keeps
  `SESSION_SECRET` and forwards to the gateway, exactly as it does for the browser.
- The app makes its own random device session id (same 32-hex format as the web
  `pocket_session` cookie), keeps it in the iOS Keychain / Android Keystore via
  `expo-secure-store`, and sends it as the `pocket_session` cookie.
- Telegram sign-in is the same per-device flow as the web login form (`/session`).
- Uploads ask `GET /files/upload` for a short-lived signed ticket and send the bytes straight
  to the gateway, like the web does. No secret, Telegram session or API hash is in the app.

Routes used: `GET/POST/DELETE /session`, `GET /files`, `DELETE /files/:id`,
`GET /files/upload`, `GET /files/:id/preview`, `GET /files/:id/download`.

## Run

```bash
npm install                      # from the repo root (npm workspaces)
cp apps/mobile/.env.example apps/mobile/.env   # set EXPO_PUBLIC_API_URL
npm run start -w @telegram-drive/mobile        # then press a (Android) or i (iOS)
```

`expo-secure-store`, `expo-video` and the other modules used here ship in Expo Go, so Expo Go
works for development. For a store build use EAS (`npx eas-cli build`), which needs your own
Expo account. Do not submit to a store without approval.

## Checks

```bash
npm run lint -w @telegram-drive/mobile
npm run typecheck -w @telegram-drive/mobile
npm run test -w @telegram-drive/mobile
cd apps/mobile && EXPO_PUBLIC_API_URL=https://example.com npx expo export --platform android
```
