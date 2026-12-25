# SM-01 | Establish the release source

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Release lead
Requires: No prior job
Owned work: Read-only inspection, then integration branch preparation

Find the correct checkout, active jobs and candidate history before any source changes. Record the current machine, native OS, worktrees, branch, full SHA, remotes, tracked changes, submodules, release locks, staged binaries and any running launch-builds-2 or release driver. Do not interrupt an active build. Use these checks from the project root.

~~~bash
git remote -v
git status --short --branch
git worktree list
git fetch origin master design/stitch-journeys-20261215
git rev-parse HEAD origin/master origin/design/stitch-journeys-20261215
git rev-list --left-right --count origin/master...origin/design/stitch-journeys-20261215
git diff --stat origin/master...origin/design/stitch-journeys-20261215
git branch -a --contains 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
git submodule status --recursive
cat version.txt version.json
~~~

On 16 December the design tip was 25 commits ahead of beafe9b545ccb37a52d31bfafab0984bf138092d with zero behind. Review the actual difference and any later changes. Verify §K, its ledger entry and the approved checklist against the current tree. Review LIBS/UI/STITCH/sanctissimissa-refresh-20261215/REVIEW.md. Keep the prototype outside the shipped app. Select an existing clean integration branch containing both approved histories, or prepare one from current master. Incorporate design work in SM-02 following the required document order. Preserve dirty checkouts using a separate clean worktree if necessary.

Record Play Console’s actual highest uploaded code across all tracks, including drafts, if accessible. Capture evidence from App Bundle Explorer separately from source history. The screenshot shows 2079002 installed and 300002 rejected. Historical 2133612 was built, upload unverified. Current design metadata says 300004. Treat 3.4.55531 and its state as superseded for this repair. Do not resume that release. Unknown Play history does not block local work.

Pass when the report identifies the intended remote, migration base, differences, active-job disposition, integration branch, and the origin of every version number. Distinguish observed upload history from assumptions.

## Return to the lead

Record SM-01, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
