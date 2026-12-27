# NetNest

Track your net worth across cash, investments, and debt on the web or Android. NetNest keeps your portfolio on your device. You enter balances yourself, choose a base currency, and decide when to look up prices. No account, bank connection, or backend is required.

[User guide](docs/guide.md) · [Contributing](CONTRIBUTING.md) · [Releasing](docs/RELEASING.md) · [Security](SECURITY.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/overview-dark.webp">
  <img src="docs/overview.webp" alt="NetNest desktop overview showing net worth, allocation across five categories, and the four largest holdings">
</picture>

## What you can do

- **See your net worth.** Group holdings by category or asset, subtract liabilities, and choose whether to include illiquid assets.
- **Track cash flow.** Record income, expenses, and [transfers with fees](docs/transfer-mobile.webp). Plan recurring entries and export a [filtered transaction history](docs/transactions.webp) to CSV.
- **Compare dates.** Save snapshots and explore the trend by time range or by entry.
- **Work in multiple currencies.** Set prices by hand or request an update from public providers. Change the display currency without changing how many units you own.
- **Take your data with you.** Export a full JSON backup and review its contents before restoring on another device.

<p align="center">
  <a href="docs/overview-mobile.webp"><img src="docs/overview-mobile.webp" width="32%" alt="Mobile overview with 12 holdings grouped by asset"></a>
  <a href="docs/trend-mobile.webp"><img src="docs/trend-mobile.webp" width="32%" alt="One-year net worth chart with a September snapshot selected"></a>
  <a href="docs/expenses-mobile.webp"><img src="docs/expenses-mobile.webp" width="32%" alt="Monthly cash flow and expenses broken down by category"></a>
</p>

All screenshots use fictional data. A new portfolio starts empty.

## Get started

For a packaged build, see **Releases** on GitHub. Serve the extracted web ZIP from a static web server or install the signed APK if one is attached. Android requires version 7.0 or later and an up-to-date WebView.

For example, with Python 3 installed, open a terminal in the extracted web folder, run `python3 -m http.server 8080 --bind 127.0.0.1`, and visit [127.0.0.1:8080](http://127.0.0.1:8080). Reuse the same address to see your saved portfolio.

To run from source, install **Node.js 24** with npm, then run these commands from the project directory.

```sh
npm ci
npm run dev
```

Open the local address Vite prints, usually [localhost:5173](http://localhost:5173). Choose a base currency on **Overview**, then select **Add your first holding**. Use **Rates** to add other currencies or investments.

## Where your data lives

NetNest uses local storage in your browser or Android WebView. It has no cloud sync or analytics. Once loaded, the app can record changes without a network connection. **Update rates** sends asset symbols and currency codes to [external providers](docs/guide.md#prices-and-network-requests). You can use manual prices instead.

**Export a backup before switching devices, clearing site data, or uninstalling.** Browser profiles, hostnames, and ports can have separate portfolios. Local data and exports are unencrypted. Hiding balances is a display preference. Keep backup files private.

## Build and test

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The build type-checks the project and creates `dist/`. Use `npm run preview` for a local preview. To self-host, serve the contents of `dist/` over HTTPS on a dedicated origin you control. Opening `index.html` directly from disk is unsupported.

For Android, install JDK 21 and Android SDK Platform 36 with Build Tools 35.0.0.

```sh
npm run android:sync
./android/gradlew -p android :app:assembleDebug
```

The debug APK is in `android/app/build/outputs/apk/debug/`. See [development instructions](CONTRIBUTING.md) for Android Studio, device tests, and screenshot generation. The [release guide](docs/RELEASING.md) covers signed builds.

## License and credits

NetNest is [MIT licensed](LICENSE) by NetNest contributors. Built with Ionic React, Capacitor, TypeScript, and Vite. The app bundles [DM Sans and Lucide license notices](public/licenses/), local flags, and an [alpine lake illustration](public/alpine-lake.webp) made with an [image generation prompt](assets/alpine-lake.prompt.txt). Android artwork sources are in [assets](assets/). Third-party components retain their own licenses.
