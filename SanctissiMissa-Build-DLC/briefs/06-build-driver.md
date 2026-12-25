# SM-06 | Make the complete build runnable without publication

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Release tooling engineer
Requires: SM-02
Owned work: scripts/release-state.mjs, scripts/collect-artifacts.mjs, pre-build gate, wrappers, receipts and release tests

The inspected build_all.sh forwards arguments to scripts/release-state.mjs. Default STAGE_ORDER runs web-deploy before native builds. The original driver has no --build-only flag. Never run it unchanged for this assignment. First check for a newly implemented equivalent that meets this contract. If none exists, implement the following scoped change after SM-02.

Add an orthogonal --build-only flag accepted with --restart or --resume-only, retaining existing mutual exclusions and existing authorised default release behaviour. Persist the selected profile at creation and through stampPending, completion, interruption, receipt validation, archive and resume. Older states belong to their original profile. Reject cross-profile resumes. Determine required stages from the profile in every validator, loop, pending calculation and collect check. Exclude only web-deploy in build-only mode. Never set a fake deployment success. Ensure neither npm hooks nor fallback paths invoke deploy-web.mjs, Surge, store uploads or CI publication. Keep deploy status explicitly out of scope.

The required build stages are test, web, linux, windows, windows-msi, windows-msix, android-release, symbols and collect. The canonical list omits android-debug despite a stale help entry. Fix stale help. Preserve exit 2 for pending host work and keep failures distinct. Native Linux owns cross-Windows PE and NSIS, Android and final collection. Native Windows owns MSI and MSIX. Both hosts must match stamped sourceHead, corpus and .env hashes or documented absence, and the current release state.

Correct flat collection in the same approved workstream. Set the real archive directory to dist/<version>/ using version.json.version, with an explicit dist/latest relative symlink to the completed version. A directory cannot also point to its own child. If the existing project has an approved different physical archive and root symlink layout, preserve that equivalent without a loop. Never replace a real directory with a link or delete earlier versions. Update all affected paths in preflight, manifests, receipts, partial handling, rubrics, tests and release-state archive. Keep dist-web/ separate. Preserve tracked dist outputs and use the configured large-file handling. Promote latest only after successful full verification. Keep APK and AAB standalone. Never zip the APK.

Use isolated project-local fixtures and a deployment spy. Test default and build-only profiles, no deployment even on retries, premature collect, exit 2, stamp interruption, Windows return, stale SHA, input drift, wrong profile, legacy state, duplicate artifact, missing symbols, flat legacy history and interrupted collection. Verify no external call and no double stamp. Test --help, npm run build:release forwarding, Linux Bash and Windows argument parsing. Keep the driver’s host stages intact.

Pass when a complete simulated build crosses both hosts with one stamp, exactly nine required stages, zero publisher calls and an honest terminal state. Update the lead with the exact verified syntax. Never edit completedStages by hand.

## Return to the lead

Record SM-06, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
