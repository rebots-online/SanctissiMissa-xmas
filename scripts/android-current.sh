#!/usr/bin/env bash
# Produce the Android set with the repository's Tauri and Gradle signing configuration.
set -euo pipefail
project=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$project"
if [[ ${1:-} != --integration ]]; then unset SAM_INTEGRATION_PIN; fi
v=$(node --input-type=module -e "import {version} from './scripts/release-paths.mjs'; console.log(version)")
prefix="sanctissimissa-v$v"
dist=$(node "$project/scripts/release-paths.mjs" directory)
if [[ ${1:-} == --integration ]]; then
  cd "$project/dist-integration/${SAM_INTEGRATION_PIN:?}/source"
  [[ $(git rev-parse HEAD) == "$SAM_INTEGRATION_PIN" && "$dist" == "$project/dist/v$v" ]]
fi
out=src-tauri/gen/android/app/build/outputs
case "${1:-}" in
  --finish) ;;
  --integration|--frozen|"")
    node "$project/scripts/release-paths.mjs" prepare "$prefix-android-universal-release.apk" "$prefix-android-universal-release.aab" "$prefix-android-native-debug-symbols.zip"
    mkdir -p "$out"
    for folder in "$dist/native-ui" "$dist/android" "$dist/android/gradle"; do
      [[ ! -L "$folder" ]] || exit 1
      mkdir -p "$folder"
    done
    for dir in apk bundle native-debug-symbols; do
      dest="$dist/android/$dir"
      [[ ! -L "$dest" ]] || exit 1
      mkdir -p "$dest"
      if [[ -L "$out/$dir" ]]; then
        case "$(readlink "$out/$dir")" in
          "$project"/dist/v*/android/"$dir") ln -sfnT "$dest" "$out/$dir" ;;
          *) echo "Unmanaged Gradle link: $out/$dir" >&2; exit 1 ;;
        esac
      elif [[ -e "$out/$dir" ]]; then
        echo "Preserved prior Gradle outputs: $out/$dir. Use a fresh checkout." >&2
        exit 1
      else
        ln -s "$dest" "$out/$dir"
      fi
    done
    if [[ ${1:-} != --integration ]]; then
      node scripts/provision-secrets.mjs
      npm run build
    fi
    cmp assets/missal.db dist-web/missal.db
    # Tauri load_corpus already embeds the complete database.
    for entry in dist-web/*; do
      [[ "$entry" == dist-web/missal.db ]] || cp -al "$entry" "$dist/native-ui/"
    done
    export CARGO_PROFILE_RELEASE_DEBUG=2 CARGO_PROFILE_RELEASE_STRIP=false
    export JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:-} -Djava.io.tmpdir=\"$dist/android/gradle\""
    config=$(node -e 'console.log(JSON.stringify({build:{beforeBuildCommand:"",frontendDist:process.argv[1]}}))' "$dist/native-ui")
    node_modules/.bin/tauri android build --apk --aab --ci -c "$config"
    ;;
  *) exit 2 ;;
esac
apk="$out/apk/universal/release/$prefix-universal-release.apk"
aab="$out/bundle/universalRelease/$prefix-universal-release.aab"
tools=$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -print | sort -V | tail -1)
"$tools/apksigner" verify "$apk"
"$tools/zipalign" -c -P 16 4 "$apk"
code=$(node -p 'require("./version.json").versionCode')
badging=$("$tools/aapt2" dump badging "$apk")
[[ "$badging" == *"package: name='mba.robin.helloword' versionCode='$code' versionName='$v'"* ]]
jarsigner -verify "$aab" | grep -F 'jar verified.'
node "$project/scripts/release-paths.mjs" native "$apk" "$prefix-android-universal-release.apk"
node "$project/scripts/release-paths.mjs" native "$aab" "$prefix-android-universal-release.aab"
if [[ "${1:-}" != --frozen ]]; then bash "$project/scripts/package-android-symbols.sh" --current; fi
