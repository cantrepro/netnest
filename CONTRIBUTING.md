# Contributing to NetNest

Use fictional names, balances, and symbols in issues, pull requests, screenshots, and tests. Keep personal portfolios, exports, local SDK settings, and signing files out of the repository. For a security concern, see [SECURITY.md](SECURITY.md).

## Web development

Use Node.js 24 (see `.nvmrc`), npm, and Git. Start in the repository root.

```sh
npm ci
npm run dev
```

The app uses Ionic React and TypeScript. Pages live in `src/pages` and shared UI in `src/components`. Keep calculations and transaction rules in `src/domain`. The tracker in `src/state` owns local persistence, backup migration, and rate refreshes. Both the WebView and Android worker use `src/services/rateProviders.ts`.

When changing saved data, keep previous backups readable. Add a migration test using a minimal fictional portfolio. Cover calculation changes with unit tests, and exercise user-visible changes at both mobile and desktop widths.

## Checks before opening a pull request

```sh
npm run source:check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
git diff --check
```

- `npm test` runs Vitest once. Use `npm run test:watch` while editing.
- `npm run build` runs TypeScript and builds both the web app and the Android rate worker. Rebuild before running browser tests.
- The browser suite starts its own preview on `127.0.0.1:4173`. Stop other servers on this port first. On Linux, `npx playwright install --with-deps chromium` also installs browser system dependencies.
- Run `npm run screenshots` to rebuild and refresh the README images in `docs/`. Review each image before committing it. The [gallery tests](tests/browser/gallery.spec.ts) use a fixed date and [fictional fixtures](tests/fixtures/portfolio.ts). The [gallery styles](tests/browser/gallery.css) frame the captures separately from the app. Normal tests leave the images alone.
- `npm run source:check` flags common private files, generated artifacts, and version mismatches. Review staged paths and contents as well. If a new JSON file is essential to the project, explicitly allow its path in `.gitignore` and `scripts/sources.mjs`.

## Android development

Use JDK 21, Android SDK Platform 36, Build Tools 35.0.0, and Platform Tools. Set `ANDROID_HOME` to the SDK directory or let Android Studio create an ignored `android/local.properties`. Use the checked-in Gradle wrapper. On Windows, use `android\gradlew.bat` in place of `./android/gradlew`.

```sh
npm run android:sync
./android/gradlew -p android :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest :app:assembleRelease
```

Repeat the sync after changing web code or Capacitor plugins. To use Android Studio, run `npm run android:open` after syncing. The release APK created by Gradle is unsigned. Follow the [release guide](docs/RELEASING.md) to package a signed build.

Connect a test device with USB debugging enabled or start an emulator. The CI job uses API 35 and x86_64.

```sh
adb devices
./android/gradlew -p android :app:connectedDebugAndroidTest
```

The instrumentation tests exercise the bundled QuickJS worker with simulated provider responses and the export file provider. Use a disposable test profile for manual testing. Verify a cold start, a transfer, backgrounding during a rate update, and an export/restore round trip through the Android share sheet.

## Pull requests

Describe the user-visible change, explain how you verified it, and include fictional before/after screenshots for layout changes. Keep generated builds out of the diff. Review both **Web** and **Android** checks in [CI](.github/workflows/ci.yml).
