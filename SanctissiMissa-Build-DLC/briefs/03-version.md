# SM-03 | Restore the Android upgrade path

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Versioning engineer
Requires: SM-02
Owned work: scripts/stamp-version.mjs, version tests and related approved validation

Correct the source of the number. The existing multiplier 100000 produces 300004 for 3.4.55531, below the installed 2079002. Keep mba.robin.helloword, the existing signing lineage, automatic minor increment, display build and desktop version semantics. Retain Tauri autoIncrementVersionCode=false. Never fix this by manually editing generated Gradle output.

Implement the proposed versionCode = MAJOR * 1000000 + MINOR in the canonical stamper if the architecture and current Play history allow it. Keep the existing MINOR < 100000 constraint unless explicitly revised. Require safe positive integers within Play’s 2100000000 limit. Compare against the highest known prior code for a fresh release and reject collisions or downgrades. When a higher code already exists, have the architect specify a durable higher sequence before stamping. Keep the same code on a matching resume. Unknown Play maximum must be labelled UNVERIFIED for upload, not invented or used to prevent independent local tests.

Test the calculation without stamping the working tree. Cover 3.4 → 3000004, 3.5 → 3000005, 3.6 → 3000006, a major boundary, invalid input, overflow, equal code, lower code, and an interrupted run. Show that 3000005 exceeds both 2079002 and 2133612. This example applies only if 3.4 is still the predecessor.

Verify propagation into version.txt, version.json, package manifests, Rust metadata, src-tauri/tauri.conf.json, Tauri properties and Gradle. After SM-08, compare actual APK and AAB manifests with the release record. Verify unchanged package identity and certificate lineage, accounting for Play App Signing. Do not invoke npm run stamp independently.

Pass the code task on tested deterministic generation with no real release stamp. Leave the binary cross-check to SM-10 and identify it in the handoff.

## Return to the lead

Record SM-03, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
