# Lite release operation

Owner: release engineering | RA-20261222 | Toronto 2026-12-22 | Scope: master | Policy: Admin-Manual CC2, CC4, CC11, CC12, CC14, TC10

## Commands

From a master checkout with its existing origin, use Python 3.12, Node 24 and Git. The product toolchains must be installed locally. The hosted workflow prepares its own toolchains.

- `bash build_all.sh --doctor` checks version mirrors and production signing inputs without stamping, printing secrets or compiling.
- `bash build_all.sh` reserves and pushes a fresh version. Linux builds web, Linux and production Android for arm64-v8a, armeabi-v7a, x86 and x86_64. Windows and macOS build web and the corresponding desktop packages.
- `bash build_all.sh --platform android` limits a fresh invocation to production Android. Use web, windows, linux or macos for the other individual targets. Run desktop targets on the matching OS.
- `bash build_all.sh --hosted` dispatches the full matrix via authenticated GitHub CLI. It starts the run only. The same operation is available from Actions → Hosted native releases → Run workflow. Run from master. The older Actions entry points delegate to this matrix. No push triggers, deployments or store submissions.
- After a failure, correct its cause and start a new invocation. Re-running an old GitHub job is refused to prevent version reuse. Fetches and pushes have bounded retries. Builds and signing are never silently repeated. Failed receipts remain marked failed. Independent platform jobs continue.

## Inputs and trust

Use the approved local Admin-Manual at `$ADMIN_MANUAL_ROOT`, in the home directory, next to the project, or at /workspace/Admin-Manual. The PlayStore directory under CREDENTIALS supplies production.keystore plus signing.env or keystore.properties. Never commit these into the product. Hosted jobs cannot access private workstation files. They require Actions secrets ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD for the same key. The workflow has no operation to copy secrets to GitHub. Android refuses to proceed without signing inputs. Only use trusted code on master. Preserve the app's private billing configuration separately.

Only the pre-build version reservation and successful-build publisher have repository write permission. The build jobs check out the same pushed revision. No platform or ABI build job gets permission to commit or deploy. The inactive Forgejo definition assumes a separately provisioned local Linux host. No Forgejo installation is created.

## Output and acceptance

Each current artifact is linked at `dist/<stamped-name>`, backed by `dist/v<version>/<stamped-name>`. Native toolchains retain internal paths. The controller hard-links their files without copying finished packages. Native outputs and dist must be on the same filesystem. Symbols and web archives are written directly to the version directory. Manifests include hashes, byte counts, revision, working-tree flag and pending acceptance. Preserve the version directories. Windows or macOS packaging alone makes no assertion of Store signing or notarization.

### Automatic hosted build completion and customer downloads

The dispatched canonical master build reserves and pushes one actual build stamp before any platform starts. Four Android production ABI jobs assemble one universal signed APK and matching AAB, together with desktop and web jobs. Only a successful full matrix triggers the verified publisher automatically. It checks source identity, job set, artifact names, immutable reserved revision, byte counts and SHA-256 inventories.

Once the publisher verifies the complete downloaded set, it pushes and reads back `dist/sanctissimissa-v<version>-verified-build.json`. This **build-only** receipt records run ID, reserved revision, artifact version and deterministic inventory digest; it does not assert publication or durable archive completion. The publisher then alone calls the canonical stamper's compare-and-swap success tail. The next development minor and actual epoch BUILD, all tracked version mirrors, and `dist/sanctissimissa-v<version>-next-development.json` advance automatically. It preserves a valid already-later master source, and a publication retry does not increment again. A successful actual build therefore advances source even if public transport subsequently fails.

The built artifact version, stamped revision, filenames and digests never change. The publisher creates/verifies a candidate Release using only the customer distribution allowlist: universal APK and AAB, Linux DEB/RPM/AppImage, Windows EXE/setup EXE, macOS DMG, web ZIP, and a public checksum file listing just these distribution packages. No JSON, workflow, workflow link, internal inventory or native debug symbol ZIP is attached. The candidate is not promoted to latest or represented as device/purchase/deployment accepted by this transaction.

The full internal inventory, source provenance, manifests, public and internal checksums, and native debug symbols remain under project-root `dist/v<version>/`, and the Git production archive is verified before updating the durable completion summary. Public packages above Git's file-size limit are retained through exact verified Release assets, with the internal index recording their size, SHA-256 and download URL. The archive's `dist/latest` pointer indicates the most recent verified archived build; it is not the working development version.

Native symbol ZIPs above the Git size ceiling are retained without LFS by byte-exact ordered `.part-0001`, `.part-0002`, etc. pieces, each strictly below 95 MB. The internal archive records each part's byte size and SHA-256, plus the original ZIP size and digest. The publisher verifies the combined byte stream and reconstructs the original ZIP at its logical dist path on readback (without overwriting an existing file). Manual reconstruction, only if the original is absent, uses the recorded part order and verifies the reconstructed size/digest against the manifest; e.g. `(set -C; cat "$zip".part-* > "$zip")` and `sha256sum "$zip"`. These parts and reconstructed ZIP are internal, never customer Release assets.

The operator-cleaned historical v3.16.66214 release retains its original archive index and exact distribution assets. The publisher can recover its original native symbol ZIP from the source-run Actions artifact while available, verify the original manifest and retain ordered parts with a separate internal retention receipt. It will not restore the removed public attachments, notes, or workflow links.

### Operator acceptance

For a hosted build, retain the artifacts before GitHub expires them. Extract each platform inventory and its files into the same root version directory in a checkout at the stamped commit. Put the separately downloaded APK alongside them. Run `bash build_all.sh --accept evidence.json`. It checks all five manifests, recreates missing current links for intact files and rejects conflicting files. The evidence JSON has top-level `version`, `revision` and one object each for `installation`, `functionality`, `purchase`, and `deployment`. Each object requires `passed` set to true, a relative `file` and its `sha256`. Store evidence outside the public repo. Retain device captures, rubric results, redacted payment confirmation and entitlement, and live version checks. Review the actual evidence before declaring success. The command cannot prove the truth of an attestation or publish anything.

## Validation record · 2026-12-20

Exercised the release controller in isolated master repositories with local Git remotes using the product version surfaces. Sequential fresh stamps advanced the minor and Play code, pushed the scoped metadata and refused reuse on a GitHub retry. Missing credentials produced a failed Android receipt without starting a compiler. Missing manifests prevented acceptance. GitHub workflow files passed actionlint 1.7.7. No new production stamp was consumed.

The existing SanctissiMissa 3.7.58388 ARM64 signed APK and AAB passed the artifact checks for application ID, version, non-debuggable APK, 16 KiB ZIP alignment, signatures and matching ARM64 app payloads. Symbols and current links were produced in isolation. The missing corpus path refused to use a partial public copy. The approved December 17 corpus passed the pinned SHA-256 check. The Windows MSIX is unsigned.

Pending: a fresh end-to-end native run on provisioned hosts for this revised pipeline, device installation, feature checks, a live purchase and entitlement, deployment and acceptance evidence. The December 20 validation record did not upload a production key or publish a release; later release history is independent.

**macOS on request (2026-12-22):** Keep the existing Apple Silicon DMG build recipe and retain its output with the other versioned artifacts. Experimental, not a marketed or formally supported platform. Provide it if asked and disclose actual signing/notarization and launch verification status; do not enroll in Apple Developer or trigger Mac-only rebuilds solely for this optional distribution. Existing signed Android and other platform acceptance checks still apply.
