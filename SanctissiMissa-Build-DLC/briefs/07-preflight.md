# SM-07 | Integrate repairs and qualify the source

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Independent reviewer and integration lead
Requires: SM-03, SM-04, SM-05, SM-06
Owned work: Integration worktree, release tests and preflight evidence

Merge the approved commits in dependency order. Resolve shared file changes against the signed design and scope. Confirm git status, head and diff checks. Review the complete test plan in exhibits/acceptance.md. Install host-local dependencies from the lockfile. Keep prior local work intact. Check the configured Node runtime supports node:sqlite and --experimental-strip-types. Verify Cargo offline dependencies, Tauri, Linux WebKit and packaging tools, cargo-xwin and NSIS, Android SDK, NDK, Java, signing configuration, and Windows MSVC, SDK, WiX and packaging tools. Record actual versions and actual tool failures.

Run on native Linux with the real release data. Preserve logs and the first failing exit code for each job.

~~~bash
git diff --check
git status --short --branch
node --version
npm ci
npm test
npm run build:vite
sha256sum assets/missal.db public/missal.db dist-web/missal.db
bash build_all.sh --help
~~~

Confirm npm run build:vite compiles TypeScript and builds the PWA only. Avoid build:web because it deploys. Confirm ingest tests were not skipped. Check database integrity, complete content and rendered reader with cold cache and warm upgrade. Run J1–J13 from the project review against full data. Verify links, annotations, exact return, reload and restore. Record actual results and exceptions. Check that test and build hooks did not leave unreviewed tracked drift.

Check version code arithmetic and resolved Billing Client, no unplanned pricing changes and no web publishing path for the chosen profile. Verify generated Android configuration survives regeneration. Verify signing inputs are available through the configured release process, and that environment provisioning is consistent before hashes freeze. Resolve any legacy release.lock through the established preservation workflow. Do not resume 3.4.55531. Confirm no competing job is writing state.

Pass when the integration SHA and inputs are reproducible, build-only mode is proven, preflight succeeds and required fixtures are available. Label unavailable external checks accurately. Continue local build work where feasible. Any unverified reader fix stays out of release claims.

## Return to the lead

Record SM-07, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
