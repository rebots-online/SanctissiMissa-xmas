#!/usr/bin/env bash
# Run inside a SanctissiMissa Git checkout on Linux. No publishing.
set -euo pipefail
umask 077
stop() { echo "$*" >&2; exit 1; }
mode=all
if (( $# )); then
  [[ $# == 1 && $1 == --web-only ]] || stop "Usage: bash scripts/build-integration.sh [--web-only]"
  mode=web
fi
unset OPENROUTER_API_KEY VITE_OPENROUTER_API_KEY
root=$(git rev-parse --show-toplevel)
cd "$root"
sha=735ec31f580bdd370e716f98647beedea219839a
ref=$sha
db=$root/assets/missal.db
props="${SAM_KEYSTORE_PROPERTIES:-$root/src-tauri/gen/android/keystore.properties}"
[[ "$props" == /* ]] || props="$root/$props"
[[ -r "$db" && -f "$db" && $(stat -Lc %s "$db") -ge 197287936 ]] || stop "Expected the full assets/missal.db in this checkout."
for tool in node npm zip unzip; do command -v "$tool" >/dev/null || stop "Missing $tool"; done
if git cat-file -e "$sha^{commit}" 2>/dev/null; then
  url="$root"
else
  url=$(git remote get-url origin) || stop "Fetch the pinned source into this checkout first."
  if [[ "$url" != /* && "$url" != *:* ]]; then url="$root/$url"; fi
fi
dist="$root/dist"
[[ ! -L "$dist" ]] || stop 'Refusing symlinked dist/.'
mkdir -p "$dist"
[[ $(realpath "$dist") == "$root/dist" ]] || stop 'Output directory escaped project.'
base="$root/dist-integration"
[[ ! -L "$base" ]] || stop 'Refusing a symlinked dist-integration directory.'
git check-ignore -q -- dist-integration/ || stop 'dist-integration/ must be ignored by this project.'
mkdir -p "$base"
[[ $(realpath "$base") == "$root/dist-integration" ]] || stop 'Build directory escaped the project.'
run="$base/$sha"
work="$run/source"
mkdir -p "$work"
[[ $(realpath "$work") == "$work" ]] || stop 'Redirected pinned source.'
if [[ ! -d "$work/.git" ]]; then
  git init -q "$work"
  git -C "$work" fetch --depth=1 "$url" "$ref"
  [[ $(git -C "$work" rev-parse FETCH_HEAD) == "$sha" ]] || stop 'Unexpected source commit.'
  git -C "$work" checkout -q --detach "$sha"
fi
cd "$work"
[[ $(git rev-parse HEAD) == "$sha" && -z $(git status --porcelain --untracked-files=no) ]] || stop 'Pinned application source changed.'
export SAM_INTEGRATION_PIN="$sha"
export CARGO_TARGET_DIR="$work/src-tauri/target"
mkdir -p assets
[[ -e assets/missal.db ]] || ln -sT "$db" assets/missal.db
cmp "$db" assets/missal.db
npm ci --ignore-scripts
npm run build
cmp "$db" dist-web/missal.db
node "$root/scripts/release-paths.mjs" web
if [[ $mode == web ]]; then exit 0; fi
for tool in cargo java; do command -v "$tool" >/dev/null || stop "Missing $tool for Android"; done
[[ -f "$props" && -r "$props" ]] || stop "Android requires a readable SAM_KEYSTORE_PROPERTIES file or the checkout's ignored src-tauri/gen/android/keystore.properties."
props=$(realpath "$props")
if [[ ! -e src-tauri/tauri && ! -L src-tauri/tauri ]]; then
  ln -sT ../node_modules/.bin/tauri src-tauri/tauri
fi
node src-tauri/tauri --version
sdkconfig=src-tauri/gen/android/local.properties
if [[ -r "$root/$sdkconfig" && ! -e "$sdkconfig" && ! -L "$sdkconfig" ]]; then
  grep -E "^sdk\.dir=" "$root/$sdkconfig" > "$sdkconfig" || true
fi
key=src-tauri/gen/android/keystore.properties
git check-ignore -q "$key" || stop 'Signing configuration is not ignored by Git.'
ln -sT "$props" "$key"
trap 'if [[ -L "$key" && $(readlink "$key") == "$props" ]]; then unlink "$key"; fi' EXIT
export CARGO_PROFILE_RELEASE_DEBUG=2 CARGO_PROFILE_RELEASE_STRIP=false
export RUSTFLAGS="-C link-arg=-Wl,--build-id=sha1 -C link-arg=-Wl,-z,max-page-size=16384 -C link-arg=-Wl,-z,common-page-size=16384"
bash "$root/scripts/android-current.sh" --integration
