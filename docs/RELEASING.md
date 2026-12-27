# Releasing NetNest

This checklist targets **v1.0.0**. It uses Bash, Git, GitHub CLI (`gh`), Node.js 24 with npm, `tar`, `zip`, and `shasum`. Android packaging also requires [the Android toolchain](../CONTRIBUTING.md#android-development). Keep signing credentials on your own machine. CI builds unsigned release binaries and never needs a signing secret.

## 1. Create the first public repository

Skip this section for subsequent releases. Start in the prepared source directory. Choose a **new, empty location** for the copy. The last component must not already exist.

```sh
npm run source:check &&
npm run source:copy -- ../netnest &&
cd ../netnest &&
git init -b master &&
git add --all &&
git update-index --chmod=+x android/gradlew scripts/package-release.sh &&
git diff --cached --check
```

Stop here if any command failed. The helper copies current source files, including new files, and skips deleted and ignored files. It leaves behind `.git`, old commits, and remotes. Review the new tree manually before publishing. Automated checks cannot recognize every private detail.

```sh
git rev-parse --show-toplevel
git remote -v
git ls-files
git diff --cached --stat
git diff --cached
git config user.name
git config user.email
```

Check the screenshots, sample data, filenames, and commit identity. If you prefer, configure your GitHub no-reply email in this repository before the first commit. Confirm the Android application ID `app.netnest.mobile` before distributing a build.

```sh
git commit -m "Release NetNest 1.0.0"
git log --oneline
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Check that the log has exactly one commit. Run the [Android checks](../CONTRIBUTING.md#android-development) on a machine with the SDK. Confirm `git status --short` is empty.

Authenticate with `gh auth login` if needed. Choose **one** way to set up the remote.

- To [create the repository with GitHub CLI](https://cli.github.com/manual/gh_repo_create), run the following commands from the new directory.

```sh
gh auth status
gh repo create netnest --public --source=. --remote=origin --push \
  --description "Local-first net worth tracker for the web and Android"
```

- If you create it on GitHub yourself, choose a public, empty repository without starter files. Replace `OWNER` with your GitHub user or organization and use its actual URL.

```sh
git remote add origin https://github.com/OWNER/netnest.git
git push -u origin master
```

## 2. Configure GitHub

- Confirm **master** is the default branch. Check the rendered README, screenshots, license, and repository description. Suggested topics include `personal-finance`, `net-worth`, `local-first`, `ionic`, `capacitor`, `react`, and `android`.
- In **Settings → Actions → General**, allow the pinned actions used by [CI](../.github/workflows/ci.yml), including Gradle and the Android emulator runner. The workflow requests read-only repository contents. Check that **Web** and **Android** both pass on the first push.
- In **Settings → Rules → Rulesets**, create an active [branch ruleset](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets) for `master`. Block deletion and force pushes. Require pull requests and the **Web** and **Android** status checks once they have run. A solo maintainer can require zero approving reviews. If you protect `v*` tags, restrict updates and deletion while leaving tag creation available to the release maintainer.
- Review [repository security features](https://docs.github.com/en/code-security/getting-started/github-security-features). Enable private vulnerability reporting, Dependabot alerts and security updates, secret scanning, and push protection where available. Weekly dependency updates are configured in [dependabot.yml](../.github/dependabot.yml).

## 3. Prepare a signing key for Android

Skip this section for a web-only release. Export a backup on any device running an earlier build before trying to replace it. Android requires the same signing identity for updates. Switching from a debug build may require uninstalling it and restoring a backup.

Use an existing release key with alias `netnest` if you have one. Otherwise, run this **once**, outside CI, and follow the password prompts.

```sh
mkdir -p "$HOME/.netnest"
chmod 700 "$HOME/.netnest"
keytool -genkeypair -storetype PKCS12 -keystore "$HOME/.netnest/netnest-release.p12" \
  -alias netnest -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=NetNest"
chmod 600 "$HOME/.netnest/netnest-release.p12"
```

Keep an encrypted backup of the keystore and protect the password separately. Reuse this key for future APKs. To select another location, set `NETNEST_KEYSTORE` to the absolute path. Set `ANDROID_HOME` to your SDK directory. See Android's [app signing guide](https://developer.android.com/studio/publish/app-signing).

## 4. Tag the tested commit

Confirm that `package.json`, `package-lock.json`, Android `versionName`, and [release notes](releases/v1.0.0.md) agree. Android `versionCode` starts at `1` and must increase for every subsequent public build. Wait for a green CI run on the exact commit you intend to tag.

```sh
git switch master
git pull --ff-only origin master
git status --short
git log -1 --oneline
npm run source:check
git tag -a v1.0.0 -m "NetNest v1.0.0"
git push origin v1.0.0
```

Wait for **Web** and **Android** on the tag too. Confirm both runs in **Actions**. Never move a public tag to a different commit.

## 5. Package and verify

Choose **one** packaging command. Run it from the clean tagged checkout, after installing Chromium in step 1.

```sh
# Web ZIP and signed Android APK
npm run release:package -- --android

# Or web ZIP only
npm run release:package
```

The [packaging script](../scripts/package-release.sh) builds a fresh archive of the tag with `npm ci`, runs unit and browser tests, and writes files to `release/v1.0.0/`. Android packaging runs lint, checks APK alignment, prompts for the keystore password, signs with [apksigner](https://developer.android.com/tools/apksigner), and prints the signing certificate fingerprint. Compare it to your saved fingerprint on subsequent releases. Existing output directories are never intentionally overwritten.

```sh
(cd release/v1.0.0 && shasum -a 256 -c SHA256SUMS)
unzip -t release/v1.0.0/NetNest-v1.0.0-web.zip
```

Extract the ZIP outside the repo and serve it locally. Check the first holding, a transfer, a snapshot, and a backup round trip. Install the signed APK on a test device, check the share sheet, and background the app during a rate update. Use fictional data throughout.

## 6. Draft, review, and publish

Check the directory contains only `NetNest-v1.0.0-web.zip`, `SHA256SUMS`, and optionally `NetNest-v1.0.0.apk`. Never upload a debug or unsigned APK. Create a [draft release](https://cli.github.com/manual/gh_release_create) for the existing tag. Attach only the files listed in the checksum manifest and the manifest itself.

```sh
dir=release/v1.0.0
files=("$dir/NetNest-v1.0.0-web.zip" "$dir/SHA256SUMS")
if [[ -f "$dir/NetNest-v1.0.0.apk" ]]; then
  files+=("$dir/NetNest-v1.0.0.apk")
fi
gh release create v1.0.0 --verify-tag --draft --title "NetNest v1.0.0" \
  --notes-file docs/releases/v1.0.0.md "${files[@]}"
gh release view v1.0.0 --web
```

Review the notes, asset names, sizes, and tag. Include the signing certificate SHA-256 fingerprint in the notes when distributing an APK. Download the draft assets to a separate directory and rerun `shasum -a 256 -c SHA256SUMS` there. Then [publish as the latest stable release](https://cli.github.com/manual/gh_release_edit).

```sh
gh release edit v1.0.0 --draft=false --latest
gh release view v1.0.0 --web
```

Check the public release page while signed out. GitHub supplies source archives automatically. Keep generated assets and the keystore outside version control.
