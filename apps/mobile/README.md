# Pocket mobile (Android + iOS)

Expo (React Native, TypeScript) app for Pocket. It uses the same backend, database and
Telegram storage as the web app, so a file uploaded on the phone shows up on the web and
the other way round.

## How it talks to Pocket

```
phone ──(Authorization: Bearer <device token>)──> pocket-api gateway (EXPO_PUBLIC_API_URL)
                                                    └─ swaps in SESSION_SECRET + this phone's session ─> auth worker
```

- `EXPO_PUBLIC_API_URL` is the public **pocket-api gateway** URL. The app never talks to the
  auth worker or the web app, and no server secret, Telegram session or API hash is in the app.
- On the first sign-in the app calls `POST /api/devices` with `{ name, platform }` and keeps the
  returned device token in the iOS Keychain / Android Keystore (`expo-secure-store`). Every
  request then sends `Authorization: Bearer <token>`.
- Telegram sign-in is the same per-device flow as the web login form, on `/api/auth`.
- Files: `GET /api/me`, `GET /api/files`, `POST /api/files` (raw bytes, `x-file-name`, up to
  2 GB), `GET /api/files/:id/preview`, `GET /api/files/:id/download`, `DELETE /api/files/:id`.
- Log out calls `DELETE /api/devices/current`, which revokes the token and ends this phone's
  Telegram session on the server. If the gateway answers `401 DEVICE_SIGNED_OUT` (revoked or
  unknown token) the app forgets the token and goes back to sign-in.

## Run

```bash
npm install                      # from the repo root (npm workspaces)
cp apps/mobile/.env.example apps/mobile/.env   # set EXPO_PUBLIC_API_URL to the gateway
npm run start -w @telegram-drive/mobile        # then press a (Android) or i (iOS)
```

`expo-secure-store`, `expo-video` and the other modules used here ship in Expo Go, so Expo Go
works for development.

## Android preview APK (EAS)

`eas.json` has a `preview` profile that builds an installable APK for internal testing
(`distribution: internal`, `android.buildType: apk`). It reads its variables from the EAS
`preview` environment, so the gateway URL is set per profile on expo.dev, not in git.

One-time setup (needs an Expo account):

```bash
cd apps/mobile
npx eas-cli login                      # or export EXPO_TOKEN=... (expo.dev → Access tokens) for CI
npx eas-cli init                       # links the project; writes extra.eas.projectId into app.json
npx eas-cli env:create --environment preview --name EXPO_PUBLIC_API_URL \
  --value https://<your-pocket-api-gateway> --visibility plaintext
```

Build:

```bash
npx eas-cli build --profile preview --platform android
```

EAS prints a link and QR code for the APK when the build finishes. On first build EAS offers to
generate an Android keystore; let it manage one. The Android package / iOS bundle id is
`me.ayushsrivastava.pocket` (placeholder; change it in `app.json` before the first store upload,
because it cannot change afterwards). Do not submit to a store without approval.

## Checks

```bash
npm run lint -w @telegram-drive/mobile
npm run typecheck -w @telegram-drive/mobile
npm run test -w @telegram-drive/mobile
cd apps/mobile && EXPO_PUBLIC_API_URL=https://example.com npx expo export --platform android
```

## Over-the-air updates (EAS Update)

Builds from the `preview` profile listen on the `preview` channel, and `production` builds listen on `production`.
The app checks for an update when it launches and applies it on the next launch.

```bash
cd apps/mobile
npx eas-cli@latest update --channel preview --environment preview --message "What changed"
```

OTA can only ship JS/TS code and assets. Anything native needs a new build, and you need to bump `expo.version` in `app.json`
(the `runtimeVersion` follows `appVersion`) so old binaries don't get incompatible updates. Native changes include
adding or upgrading a package with native code, config plugins, `app.json` native fields (icons, splash, permissions,
package id), and the Expo SDK version.
