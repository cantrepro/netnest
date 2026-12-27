#!/usr/bin/env bash
# Build only committed source at the release tag, with no untracked or ignored assets.
set -euo pipefail

die() {
  echo "$*" >&2
  exit 1
}

android=false
case "$*" in
  "") ;;
  --android) android=true ;;
  *) die "Usage: npm run release:package [-- --android]" ;;
esac

npm run source:check
version=$(node -p "require('./package.json').version")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Expected a stable version (major.minor.patch)."
tag="v$version"
[[ -z "$(git status --porcelain)" ]] || die "Commit or move your changes before packaging."
commit=$(git rev-parse --verify "refs/tags/$tag^{commit}") || die "Create the $tag tag first."
[[ "$commit" == "$(git rev-parse HEAD)" ]] || die "Check out the $tag commit before packaging."

out="$PWD/release"
[[ ! -e "$out/$tag" ]] || die "Move the previous release/$tag directory before rebuilding."
for program in git tar zip shasum; do
  command -v "$program" >/dev/null || die "Install $program before packaging."
done
if "$android"; then
  tools="${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}/build-tools/35.0.0"
  keystore="${NETNEST_KEYSTORE:-$HOME/.netnest/netnest-release.p12}"
  [[ -r "$keystore" ]] || die "Missing release keystore. See docs/RELEASING.md."
  [[ -x "$tools/zipalign" && -x "$tools/apksigner" ]] || die "Install Android Build Tools 35.0.0."
fi

mkdir -p "$out"
work=$(mktemp -d "$out/.package-XXXXXX")
trap 'rm -rf -- "$work"' EXIT
assets="$work/assets"
mkdir "$assets" "$work/source"
git archive "$commit" | tar -x -C "$work/source"
(
  cd "$work/source"
  npm ci
  npm test
  if "$android"; then
    npm run android:sync
  else
    npm run build
  fi
  npm run test:e2e
  (cd dist && zip -Xqr "$assets/NetNest-$tag-web.zip" . -x rate-worker.js)

  if "$android"; then
    ./android/gradlew -p android :app:lintDebug :app:assembleRelease
    unsigned=android/app/build/outputs/apk/release/app-release-unsigned.apk
    apk="$assets/NetNest-$tag.apk"
    "$tools/zipalign" -c -P 16 4 "$unsigned"
    "$tools/apksigner" sign --ks "$keystore" --ks-key-alias netnest \
      --v4-signing-enabled false --out "$apk" "$unsigned"
    "$tools/apksigner" verify --verbose --print-certs "$apk"
    "$tools/zipalign" -c -P 16 4 "$apk"
  fi
)
(
  cd "$assets"
  shasum -a 256 NetNest-* > SHA256SUMS
  shasum -a 256 -c SHA256SUMS
)
mv "$assets" "$out/$tag"
echo "Packaged $commit in release/$tag/"
