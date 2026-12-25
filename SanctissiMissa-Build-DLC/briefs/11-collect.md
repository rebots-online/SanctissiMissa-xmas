# SM-11 | Collect all formats and report the build

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Release lead and independent reviewer
Requires: SM-09, SM-10
Owned work: Native Linux final collection, archive, evidence and handoff

Begin once the Windows return is verified and Android assessment is recorded, even if a device result is pending. On native Linux compare sourceHead, version identity, state, completed stages and inputs with the original attempt. Reconcile the Windows receipt and its files. Make no source commits between the stamp and collection.

PROPOSED command after SM-06, for the same verified candidate only.

~~~bash
bash build_all.sh --build-only --resume-only
~~~

Require exit 0 and all nine build-only stages complete before declaring a complete build. Exit 2 is pending work. A partial inventory can be reported but must never masquerade as full collection. Verify all 11 files in exhibits/artifacts.csv plus JSON and XML release manifests, release notes, terminal state and test evidence. Record absolute paths, bytes and SHA-256. Validate the JSON and XML against the bytes, stored version, package, input hashes and stamped source SHA. Verify the APK, AAB and symbols match SM-10 exactly. Confirm PWA offline assets, service worker update and bundled DB match. Check the Linux packages and both Windows executables and installers independently.

Preserve previous version directories. Confirm dist/<version>/ is complete, the APK remains standalone and dist/latest resolves inside the correct archive after validation. Keep the separate dist-web build output. Archive the terminal release state, leave the active state intact, and commit and push approved tracked distribution changes using the configured storage policy only after collection. Record the artifact commit separately from the source stamp. Ensure no indirect publishing job is triggered. Do not rerun the driver against a newer artifact-only HEAD.

Fill exhibits/report.md with observed results, checksums, failed tests and pending host commands. Distinguish binary completion, tested upgrade, publication readiness and deployment. No Play Console error is proven cleared until later Play validation. No deployment or store action belongs to this run. Provide Canadian English release notes only for verified changes. Preserve Ad Majorem Gloriam Dei and omit any unverified Gloria claim.

Pass on 11 verified files, complete state and evidence. Report any outstanding QA separately with exact remediation. If a platform is missing, lead with the missing output and show what succeeded. Never create dummy deliverables.

## Return to the lead

Record SM-11, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
