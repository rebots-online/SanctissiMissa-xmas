# SM-05 | Repair literal prayer directives in both languages

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Corpus and reader engineer
Requires: SM-02
Owned work: scripts/do-parse.mjs, scripts/ingest-corpus.mjs, reader filters, tests and generated corpus

Reproduce the reported symptom first. The reader prints an instruction associated with Gloria where the prayer belongs. Its exact stored spelling, date and section remain unconfirmed. Map visibility does not prove prayer expansion. Save a failing example from the real corpus with node key, section, language, raw input, resolved row and visible text.

1. Preserve current assets/missal.db, public/missal.db if present, relevant generated logs and hashes before ingestion. Use the read-only query in exhibits/directive-triage.sql on both databases. Compare the stored row to vendored Latin and English texts, the prayer dictionaries, scripts/do-parse.mjs resolveContent, the ingestion resolver, the API, src/core/liturgy/massSpecials.ts and src/ui/BilingualText.tsx. If the database is clean, inspect bundled assets, service worker caches, the running reader and an upgrade installation. Reproduce the specific failure before choosing a layer to repair.
2. The existing tests/ingest.test.ts covers standalone &Gloria when vendored sources exist. Confirm the test executes. Investigate $ and & forms, nested prayer references, decorated or inline forms found in real data, includes, punctuation, line endings and whitespace. Inspect literal ![Gloria] and other fallback markers. Unknown instructions may become italic markers. Classify candidates by grammar and context, not by a substring match.
3. Add a failing regression from a real row. Resolve valid prayer references in their source language. For a Gloria Patri invocation expect the correct full prayer beginning Glória Patri or Glory be to the Father as applicable. Do not substitute the Greater Doxology. Preserve genuine headings, legitimate red rubrics, Scripture references, response cues and day-dependent controls. Handle cycles and unresolved references with source diagnostics. Do not silently strip unknown instructions or blanket-replace the word Gloria.
4. Audit every directive family across all reader-visible sections, including Latin rows containing English expansions. Test nested expansion, missing targets, cycles and asymmetric bilingual line counts. Verify the prayer appears exactly where required without duplicate lines or lost text. Include negative controls in exhibits/acceptance.md.
5. Check VENDORED/divinum-officium/web/www and all pinned scripture sources. Build from the complete inputs, preserving the old DB before this table-rebuilding operation. Run these commands from the integration checkout only after the parser tests pass.

~~~bash
CORPUS_DESC='Resolve verified liturgical directives in Latin and English' npm run ingest
node scripts/sync-db.mjs
sha256sum assets/missal.db public/missal.db
node --experimental-strip-types --test tests/ingest.test.ts
~~~

Record SQLite integrity, corpus_meta, file/section/book totals, changed rows by language, fill-log differences and hashes. Check DOCS/CORPUS-FILL-LOG.md and update DOCS/MISSAL-DB-VERSIONS.md as appropriate. Require the complete release corpus. No bootstrap-local-1, stale public copy or runtime fetch workaround. Verify preservation or migration of annotation anchors when offsets change. Keep storage and generated-data tracking consistent with the repository.

Pass on a real failing-before and passing-after bilingual case, zero unaccounted visible engine instructions in the audited corpus, no unintended omission, and matching source/public DB bytes. Report the precise symptom as UNVERIFIED if no example can be reproduced. Finish the wider audit regardless.

## Return to the lead

Record SM-05, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
