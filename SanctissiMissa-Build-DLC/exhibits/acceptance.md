# Test matrix

Record expected, actual, build SHA, device or runtime, and an evidence path for every case. Use a fresh profile and a preserved upgrade profile. Never mark absent fixtures as a pass.

| ID | Exercise | Evidence required |
|---|---|---|
| CAL-01 | Choose 8 and 15 November 2026 | Resumed Sundays, PentEpi5-0 and PentEpi6-0, with the corresponding Mass texts. |
| CAL-02 | Choose 22 and 29 November 2026 | Pent24-0 then Adv1-0. The last Sunday after Pentecost occurs exactly once. |
| CAL-03 | Choose 13 December 2026 | Adv3-0, Gaudete. No fallback to Advent I. Verify the actual proper, not just the header. |
| CAL-04 | Select a year with no resumed Sunday and a year with a different number | Compare the local vendored calendar reference to the selected day and adjoining weeks. |
| TXT-01 | Reproduce the user’s visible Gloria instruction | Same real passage before/after, source and DB rows, Latin and English screenshots. Exact spelling still to be established. |
| TXT-02 | Run &Gloria and each observed equivalent | Full local-language Gloria Patri. No engine directive, duplicate or cross-language fallback. |
| TXT-03 | Exercise Kyrie, Introit, controls and omitted sections | Gloria in excelsis follows the selected day. Map and reader agree. Correct Gloria Patri shown independently where prescribed. |
| TXT-04 | Process a legitimate rubric, psalm citation, heading and nested include | Preserve visible text and bilingual alignment. Missing targets and cycles produce diagnostics. Inspect reader, search, excerpts and exports. |
| DB-01 | Compare source, public, web and bundled DB | Integrity ok, same SHA-256 or explained extraction evidence. Confirm real corpus identity and complete coverage against approved ledger. |
| UX-01 | Scroll, navigate and return on phone, tablet and desktop | Persistent Mass map, correct focus and anchor. Check dark mode, reduced motion and offline restart. |
| UX-02 | Highlight text and attach a private comment | After navigation, upgrade and restart, open the exact passage, preserve the comment and exclude it from shared content. |
| UX-03 | Transfer a reflection or passage to a homily | Source link survives save and reload. No private annotation leaks. Compare J1–J13 with the signed review. |
| PAY-01 | Query current products, existing entitlement and restore | Correct package and offering. No charge. One-time ownership survives restore. Record unavailable live checks. |
| PAY-02 | Simulate cancel, pending, offline, error and duplicate callbacks | No duplicate grants, false success or second payment prompt after recognised ownership. |
| BIN-01 | Check version, signers, old and new device targeting | Both artifacts match the stamp. Demonstrate compatible upgrade and record Play-only uncertainty. |
| BIN-02 | Test 16 KB, ordinary pages and symbol matching | Log page sizes, ELF evidence and symbol build IDs for shipped ABIs. |
| HOST-01 | Exercise full release fixtures twice | First pass stamps once. Resume preserves identity, transfer and receipts. No web publication or duplicate stamp. |
| HOST-02 | Inject stale state, changed input, missing MSIX, corrupt receipt or symbol mismatch | Each specific error remains visible. No partial result marked complete. No existing release lost. |
| OUT-01 | Inspect the final folder against artifacts.csv | 11 verified payloads, two manifests, notes and state. No APK inside any archive. |
