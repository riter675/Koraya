# KORAYA mobile (Android / iOS)

Expo (React Native, TypeScript, Expo Router) client for field work: sign-in with MFA and optional biometric unlock,
organization choice, monthly flows, transactions, expenses with receipt photos, approval, push notifications.
Design and security decisions: [ADR-0023](../docs/architecture/adr/0023-mobile-client.md).

## Run it locally

Prerequisites: Node 22+, the backend running on `localhost:8080` (see `docs/INSTALLATION.md`), and either an Android
emulator / phone with **Expo Go** or a development build.

```bash
cd mobile
npm ci
npx expo start --localhost
```

- **Android emulator:** forward the API and Metro ports, then press `a` in the Expo terminal.
  ```bash
  adb reverse tcp:8080 tcp:8080
  adb reverse tcp:8081 tcp:8081
  ```
- **Phone on the same Wi-Fi:** set `EXPO_PUBLIC_API_URL=http://<your-computer-ip>:8080` and run `npx expo start`
  (without `--localhost`), then scan the QR code with Expo Go (Android) or the Camera app (iOS).
- **iOS simulator:** needs a Mac with Xcode (`npx expo start`, then `i`). Without a Mac, use a physical iPhone with
  Expo Go, or build with EAS (below).

`EXPO_PUBLIC_API_URL` is compiled into the app (it is not a secret). Debug builds default to `http://localhost:8080`;
release builds refuse to start without an `https://` address.

What the app leaves to the web (sign-up, password reset, organization creation, security settings, imports, payment
recording) opens in the system browser. `EXPO_PUBLIC_WEB_URL` sets that address; it defaults to `EXPO_PUBLIC_API_URL`,
which is right behind the single-host edge proxy (web and API on one host), and to `http://localhost:3000` in a debug
build with no address set. Release builds require `https://` here too.

## Checks

```bash
npm run typecheck
npm run lint
npm test
```

## Expo Go or a development build

Expo Go is enough for everything except **push notifications** (Expo Go on Android has no remote push since SDK 53,
and the app needs an EAS project id to get a push token anyway) and the custom app icon / name. For those:

1. Create an EAS project (`npx eas-cli init`); this writes `extra.eas.projectId` into the app config.
2. Android: add FCM credentials (`eas credentials`). iOS: an Apple Developer account for APNs.
3. `npx eas-cli build --profile development --platform android` (or `ios`), install the build, then `npx expo start`.
4. Turn delivery on in the backend: `PUSH_ENABLED=true`, optionally `PUSH_EXPO_ACCESS_TOKEN`.

Without a project id the profile shows "Indisponibles dans cette version de l'application" and registers nothing.

Bundle id / package: `app.koraya.mobile` (`app.json`); change it before the first store submission if needed.

## Code that is shared with the web

These files are copies of `frontend/src/lib/...` so that amounts, dates, statuses and error messages read the same
on both clients. Each starts with a `Copied from …` line; everything below that line must stay identical:

- `src/lib/formatting/money.ts`, `dates.ts`, `status.ts`
- `src/lib/errors/api-error.ts`, `messages.ts`

Check after editing either side (from the repository root):

```bash
for f in lib/formatting/money.ts lib/formatting/dates.ts lib/formatting/status.ts lib/errors/api-error.ts lib/errors/messages.ts; do
  diff <(tail -n +2 mobile/src/$f) <(cat frontend/src/$f) > /dev/null && echo "ok $f" || echo "DIFFERS $f"
done
```

The API types are generated from the OpenAPI contract: `npm run api:types` after changing `docs/api/openapi.yaml`.

## Icons

`npm run icons` renders the PNG icons from the official brand SVGs in `frontend/public/brand` (the mark is placed,
never redrawn). It uses the frontend's Playwright install.

## What is deliberately not in the app

Administration, members and roles, security settings (password, MFA enrolment, sessions), imports, reconciliation,
reports, budgets and payment recording stay on the web. The profile screen points there.
