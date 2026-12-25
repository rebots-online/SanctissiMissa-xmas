# SM-09 | Build native Windows packages and return the release state

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Windows release operator
Requires: SM-08
Owned work: Native Windows checkout, MSI, MSIX and Windows receipt

Use the native Windows host, not WSL. Obtain the exact post-stamp sourceHead, state and input fingerprints from SM-08. Keep the Linux checkout and its outputs untouched while Windows owns the state. Verify the package version, native tools and existing publisher identity. Match assets/missal.db and .env byte hashes or the recorded absent state. Ensure Git line-ending conversions do not change frozen inputs. Install dependencies on Windows locally.

Use PowerShell. The following is PROPOSED syntax after SM-06. Do not run --restart on Windows.

~~~powershell
git rev-parse HEAD
git status --short --branch
Get-Content -Raw .\sanctissimissa-release-state.json
Get-FileHash .\assets\missal.db -Algorithm SHA256
npm.cmd ci
npm.cmd run build:release -- --build-only --resume-only
$LASTEXITCODE
~~~

The canonical driver uses scripts/sanctissimissa-v1.40.21223-windows-native-20260913.ps1. Verify the native standalone EXE, MSI first, then MSIX using the same receipt. Check declared installer version mappings, publisher and signature status, launch and upgrade on a suitable test installation. Do not equate the native executable to the separate Linux cross-build.

Exit 2 is expected if only Linux collect remains. Freeze the updated state. Return sanctissimissa-release-state.json plus the complete src-tauri/target/windows-native/ relative tree referenced by the versioned windows-native-metadata.json, including the actual EXE, MSI and MSIX. Preserve the previous Linux copy of the state before handoff. Verify every referenced relative path and SHA-256 on Linux. No fabricated receipts, no transfer of node_modules, no substitute installer.

Pass when the Windows pair, native PE and verified receipt are available to the Linux collector at the same sourceHead. If Windows is unavailable, provide the pending job and exact resume command and finish the other verifications.

## Return to the lead

Record SM-09, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
