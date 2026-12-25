# SanctissiMissa Lite v3 · Linux, Coder and runner builds

Open `dist/sanctissimissa-v<version>-android-native-debug-symbols.zip`.
Each current file is a relative link into tracked `dist/v<version>/`.
Use the corresponding APK, AAB and symbols from one stamp. The Android
driver keeps the project’s Gradle signing config and verifies the ELF
build ID for each architecture against the signed bundle. The web archive
includes the complete database, which Tauri embeds separately in Rust.

**Owner** Robin · **Revision** 1 · **Date** 2026-12-12 Toronto · **Scope** integration only · **Decision** [SAM-V3-BUILD-01](ARCHITECTURE.md) · **Execution checklist** [CHECKLIST.md](../CHECKLIST.md) · **Entry point** [build-integration.sh](../scripts/build-integration.sh)

## Know what you are building

SanctissiMissa is the parent project. Lite v3 uses Android identifier `mba.robin.helloword`, package version 3.2.50828 and configured Android version code 300002. Confirm the generated manifest and the intended store listing before any release. This guide grants no upload or deployment authority.

The script is a reproducible selection of application source. Its input is [735ec31f580bdd370e716f98647beedea219839a](https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05/commit/735ec31f580bdd370e716f98647beedea219839a). That merge includes the [journal-first UI and opt-in tour](SanctissiMissa-Lite-v3-Claude-UI-Redesign-Merge-Report.md), About during loading and the removal of the silent reader action, mini-player and active karaoke wiring. Dormant audio source, some rendering support and descriptive copy remain. Do not infer working speech or complete removal of audio-related code. Saved highlight and annotation navigation is a separate issue.

The checkout containing the script may be newer. The nested checkout always builds the pin. Uncommitted edits and later application commits are excluded. For changes to this decision, update DOCS/ARCHITECTURE.md first, CHECKLIST.md second, implementation third. Push each coherent checkpoint. Advance the pin only after reviewing the new application commit, then update the corpus requirements, guide and parent project record together.

## Start in a Coder workspace or on Linux

Use a private writable project volume with Git, Bash, GNU coreutils, findutils, Node 24 with node:sqlite and npm. Use a filesystem supporting symlinks and executable files. Keep toolchains in the workspace image. Use one project root per checkout. The first two commands are for a fresh workspace only.

```bash
git clone --branch integration/lite-3.2.50828-no-listen https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05.git
cd sanctissimissa-lite-v3.0.0-11dec2026-03h05
git status --short --branch
git rev-parse HEAD
node --version
npm --version
node -e "require('node:sqlite')"
git check-ignore -v dist-integration/
```

For an existing checkout use the integration branch with a clean working tree and `git pull --ff-only`. Stop on divergence. Keep locally edited files intact. For a runner, check out the reviewed guide/script revision with history including the application pin. If shallow, fetch the pin into the checkout before starting. The helper can fetch it from origin if the server allows direct SHA requests. Already having the object avoids needing credentials in the nested build. Do not embed tokens in remote URLs.

## Supply the corpus

Mount or restore the approved full SQLite snapshot at `assets/missal.db` inside this checkout from the project's private backup. Git excludes it. The reference size is 197287936 bytes. The helper uses this as a lower bound, then compares the copied database and web output byte for byte. Obtain the approved SHA-256 separately from the corpus maintainer. A self-computed hash alone cannot confirm provenance. Never copy a live writer's database without a consistent SQLite snapshot.

```bash
stat -Lc '%s bytes' assets/missal.db
sha256sum assets/missal.db
bash scripts/build-integration.sh --web-only
```

For a reduced preview only, run `npm ci --ignore-scripts` and `npm run build` in a **fresh disposable checkout** with neither assets/missal.db nor public/missal.db. The sync script will bootstrap vendored Bible texts, the Ordinary, selected propers and Office skeletons. An existing public database is reused. Vite empties the checkout's dist-web on rebuild. Never label this preview a full corpus build. **Avoid npm run build:web** because it invokes deployment.

## Signed Android job

Use a trusted isolated runner with an approved JDK, Rust stable, cargo-ndk, Android SDK platform 36, build-tools 36.1.0, NDK 27.0.12077973 and the project's Gradle 8.14.3 wrapper. Install these in the image before running the job. If the image lacks the Rust targets, provision them with the following command during image creation.

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
java -version
cargo --version
cargo ndk --version
rustup target list --installed
```

Set JAVA_HOME and ANDROID_HOME to the installed directories and NDK_HOME to the installed NDK directory. An existing src-tauri/gen/android/local.properties contributes only sdk.dir. Provide the existing signing key and Java properties as private, read-only job inputs inside the project tree. Use an ignored *.jks or *.keystore file. The ignored default properties path is src-tauri/gen/android/keystore.properties. SAM_KEYSTORE_PROPERTIES can select another injected file. Relative paths are resolved from the outer project root. Use an absolute storeFile path valid in this runner because Gradle resolves relative paths against the nested app. Keep storePassword, keyAlias and keyPassword in the injected properties only. Never print, archive or commit these files. Never grant a signing job to unreviewed code. Disable shell tracing and avoid other secrets, especially VITE_* variables.

```bash
git check-ignore -v src-tauri/gen/android/keystore.properties
bash scripts/build-integration.sh
```

The integration job builds the reviewed pin in dist-integration/<commit>/source. Its web ZIP, signed APK, AAB and symbols share the pin’s stamp under the outer project’s dist/v<version>/. It uses the project signing properties and removes only its signing link on exit. For a new release of the current branch use bash build_all.sh. The pin remains a separate reproduction job.

