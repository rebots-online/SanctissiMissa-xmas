## Current execution checkpoint — 2026-12-18 (Toronto)

**Read this before reorienting or making changes.** This pointer is a continuation index to the canonical architecture and checklist, not an alternative plan or permission to change scope.

- Authoritative source milestone: master merge `91099db7505ed6bdfe3bf5aa4f205687f1c2a97b`, PR #5. The Mass subway-map restoration is merged: eight named Latin signposts, deliberate in-place accordion, horizontal scrolling, current-stop and omission/anchor preservation. Rank badge, Office and Scripture excluded.
- Current task: `SM-MAP-ACCORDION-20261217`. Read `DOCS/ARCHITECTURE.md` §K.5R/§K.5R.1 and `CHECKLIST.md` SM-MAP-01 through SM-MAP-05R.1 (the evidence entry at the end). No need to rediscover implementation or repeat architectural deliberation.
- Exact source entry points: `src/core/model/massMapGroups.ts`, `src/ui/MapStrip.tsx`, `src/styles.css`, `tests/massMapGroups.test.ts`; CI/CD `.github/workflows/build-all-platforms.yml`.
- Verified: focused 8/8 tests, TypeScript, independent exact-source review, source merge. Actions 50168601875 had 644 tests / 612 pass / 18 fail; identical failed tests to pre-change run 50162306114. Integrated visual tests not executed; no full production web build, native artifact, release stamp or deployment from this change. Do not call it shipped.
- Next executable work: reconcile the actual checkout with `origin/master` without destroying aborted-session changes; re-index CodeGraph against that commit if available. Then provision the genuine `assets/missal.db` on the authorized build host and resolve remaining baseline failures without weakening mandatory gates; execute actual responsive and native tests, canonical build and Lite-first publication only after the release gates pass. No rank-badge changes, no LFS/Forgejo, no deletion or hard reset, no Cloudflare, no AAB upload before the unzipped APK is tested.
- If local branch is stale, inspect `git status --short --branch`, `git log -1`, and after `git fetch origin master` compare `HEAD...origin/master`. Fast-forward only when the checkout is clean and ancestral; preserve conflicting or uncommitted work for reconciliation. Never blindly roll back the merged restoration.

Checkpoint source: [PR #5](https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05/pull/5) · [verification run](https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05/actions/runs/50168601875). Always re-read actual HEAD and live gate evidence before a release; this checkpoint describes verified history, not the future.

ONLY AND ALWAYS comply with `~/Admin-Manual/` — save for project-scoped, previously-discussed exceptions enumerated in this CLAUDE.md.

## THE ARCHITECTURE LAW (read before anything else)

**ARCHITECTURE.md = SNAPSHOT of the finished product. CHECKLIST.md = RECIPE to make the snapshot real.**

- The program already exists, fully defined, in ARCHITECTURE.md before any code is written: every component, entity, enumeration (closed sets), relationship, workflow, screen, string, data format, algorithm, and build step. No undefined portions, no unarchitected portions, nothing "resolved later during coding," and no separate planning documents — the workflows are part of ARCHITECTURE.md itself.
- Nothing that is not in ARCHITECTURE.md may exist in CHECKLIST.md. Nothing that is not in CHECKLIST.md may be coded.
- Every CHECKLIST.md task is fully self-contained — no other task is needed to code any task — and checklist items cannot be terse: a task is as long as it must be, one full page if it needs to be, naming exact files, entities, names, formulas, strings, and acceptance.
- A 1,000-task checklist can be executed in one pass by 1,000 agents in parallel, or 500 agents in two passes. Parallelization is not about saving time — it is about forcing success: if coding a task would require asking, deciding, exploring, or improvising anything, the planning has already failed. The checklist is the last metre of the marathon.
- Failing to plan is planning to fail. If you don't know how you will finish the story, do not begin writing it. Every question asked during coding wastes all the time already spent planning.
- Only an operator decision changes the architecture. A "major change" discovered during implementation means the architecture was done wrong.

Authority order: `~/Admin-Manual/` is the organization-wide single source of truth (its index
is `MANUAL.md`); this file is the project layer — where it is silent, the manual governs.
Rules are cited by code with their operative clause inlined; full text lives in the manual:
