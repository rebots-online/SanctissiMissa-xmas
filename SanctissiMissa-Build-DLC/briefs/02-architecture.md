# SM-02 | Record the architecture and executable checklist

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Architect and checklist editor
Requires: SM-01
Owned work: DOCS/ARCHITECTURE.md first, then CHECKLIST.md and approved integration

Read all later briefs as input to the design. Modify the existing authoritative files in place. Never install these prompts as replacement project documents. Retain earlier signoffs, identify their limits, and respect any actual approval requirement for new decisions.

First commit the architecture snapshot. Include document ID, project, package, schema version, revision, as-of date with timezone, source refs and hashes, owner, role, decision status, superseded clauses, affected platforms, dependencies, invariants, evidence, rollback and approval references. Describe current versus proposed behaviour. Enumerate each changed file, function, data structure, permitted state, transition, CLI option, user-visible string, failure path and acceptance example.

Specify all of the following before assigning a coder.

- A monotonic Android version code, exact source and mirrors, authenticated Play high-water evidence, fallback when unverified, and same-version retry behaviour.
- A pinned RevenueCat dependency compatible with Billing 8 or later, purchase and restore semantics, native bridge APIs and no-charge verification.
- Bilingual directive grammar and context, source provenance, rebuild procedure, database identity, cache invalidation and preservation of notes. Separate Gloria Patri expansion from Gloria in excelsis eligibility.
- A build-only release profile with host transfer, validated completion, receipts, signing, versioned outputs, archive behaviour and no public side effects. Include the 11 deliverables and failure tests from the exhibits.
- Calendar and reader checks, exact annotations, private comments, homily drafts, restored maps and the string AD MAJOREM GLORIAM DEI.

Then commit CHECKLIST.md. Repeat the metadata with parent architecture SHA and section IDs. Give each ticket one owner, prerequisites, allowed paths, fully specified edits, interfaces, test input, expected result, command, failure recovery and required evidence. Make tickets individually executable without referring a coder to another ticket for design decisions. Record the approved integration sequence. Reconcile previously approved design work on the integration branch, preserving history. Verify both approved histories or documented equivalent changes. Do not silently self-sign new policy.

Pass when every subsequent code edit and test maps to a checklist ID and architecture clause. If the live source needs a new decision, update those two files in that order before changing that part of the code. For jobs 03–06, coordinate shared test and build files centrally.

## Return to the lead

Record SM-02, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
