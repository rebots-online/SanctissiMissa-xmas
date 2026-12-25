# SM-08 | Run the coordinated build on native Linux

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Linux release operator
Requires: SM-07
Owned work: Native Linux host and canonical release state

Run only after the build-only profile is implemented and validated. Native Linux starts the release. Use a clean integrated checkout, the actual signing setup and the complete corpus. Preserve the superseded release state, artifacts and earlier build logs. Capture each command’s output under a unique project-local evidence path. Disable partial collection for the final run. Never run a separate stamp.

PROPOSED syntax after SM-06. For a fresh candidate replacing the old state, run exactly once.

~~~bash
bash build_all.sh --build-only --restart
~~~

The wrapper should provision the host, stamp and commit once, run tests, produce dist-web/, Linux DEB and AppImage, the cross-built Windows x64 executable and NSIS installer, the signed universal Android APK and AAB, and native symbols. Confirm on disk which stages ran. Check for the absence of deployments. MSI/MSIX can remain pending while later Linux stages continue. Use the real state, not the last console line, to classify progress.

Capture version.txt, version.json, Git sourceHead after stamping, frozen input hashes, and sanctissimissa-release-state.json. Push the exact stamp commit to the authorised integration branch for the Windows checkout after confirming push-triggered automation cannot publish. Transfer only the necessary state and artifacts over existing approved channels. The state carries input hashes. Match actual provisioned inputs on both hosts. Keep one writer and avoid any source changes until collection.

Exit 2 with only Windows installer stages and collect outstanding means host handoff. On an ordinary failed stage, retain the original error and fix host issues. For unchanged source, matching state and inputs, retry with bash build_all.sh --build-only --resume-only. A pending stamp requires reconciliation before retry. Never paper over source changes, state corruption, or mismatched hashes. Apply the document sequence to a code repair and start a fresh candidate when the frozen source changes.

Pass when all Linux-owned pre-collection stages are evidenced at one stamped SHA. Hand off the Windows work and independently start APK verification once signed artifacts exist. A missing Windows host leaves the release PENDING.

## Return to the lead

Record SM-08, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
