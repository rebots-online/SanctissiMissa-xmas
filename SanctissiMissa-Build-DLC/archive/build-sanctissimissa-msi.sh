#!/usr/bin/env bash
# Run from the MSI's existing SanctissiMissa repository. Only builds locally.
set -euo pipefail
umask 077
stop() { echo "$*" >&2; exit 1; }
unset OPENROUTER_API_KEY VITE_OPENROUTER_API_KEY
root=$(git rev-parse --show-toplevel)
cd "$root"
sha=0fd35647c7d7e47e2ac94f2ae4156e0eac90f042
ref=refs/heads/integration/lite-3.2.50828-no-listen
db=$root/assets/missal.db
props=$(realpath "${SAM_KEYSTORE_PROPERTIES:-$HOME/Admin-Manual/CREDENTIALS/PlayStore/keystore.properties}")
[[ -r "$props" ]] || stop "Missing signing properties."
[[ -f "$db" && $(stat -Lc %s "$db") -ge 197287936 ]] || stop "Expected the MSI full assets/missal.db."
for tool in node npm cargo java; do command -v "$tool" >/dev/null || stop "Missing $tool"; done
url=$(git remote get-url origin)
case "$url" in
 *github.com[:/]rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05|*github.com[:/]rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05.git) ;;
 *) url=https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05.git ;;
esac
work=$(mktemp -d "$root/../sanctissimissa-0fd3564.XXXXXXXX")
echo "Isolated build in $work"
echo 'Only the pinned GitHub source plus your local database and signing configuration will be used.'
git init -q "$work"
cd "$work"
git fetch --depth=1 "$url" "$ref"
[[ $(git rev-parse FETCH_HEAD) == "$sha" ]] || stop 'Branch changed. Review before building.'
git checkout -q --detach "$sha"
mkdir -p assets
cp -L --no-clobber "$db" assets/missal.db
cmp "$db" assets/missal.db
npm ci --ignore-scripts
npm run build
cmp "$db" dist-web/missal.db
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
npm run build:android
find "$work/src-tauri/gen/android/app/build/outputs" -type f \( -name '*.apk' -o -name '*.aab' \) -print
