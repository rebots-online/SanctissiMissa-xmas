# SanctissiMissa — Post-release Roadmap

| Field | Value |
|---|---|
| Project | SanctissiMissa v3 / HelloWord Lite |
| Owner | Robin |
| Canonical repository | `rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05` |
| Branch | `master` |
| Updated | 2026-12-24 |
| Status | Proposed post-release additions; not implementation authorization |
| Coordination | Architecture → CHECKLIST → individually assigned coder; commit and push each step |
| Scope | Preserve the existing release and usus antiquior functionality |

This is the root-level forward roadmap. Current release defects, including the subway-map rehabilitation and Mass Reference blank viewport, remain in the release checklist; do not conflate them with these future additions. Before implementing a roadmap item, specify the finished product in `DOCS/ARCHITECTURE.md` and operationalize in `CHECKLIST.md`.

**Current release scope (2026-12-22):** The pre-Christmas 2026 release target includes the reader repairs and ingestion of 63 outstanding complete works, reconciliation/completion of the five existing editions, graph and vector indexing of works and commentary (including distinct editorial commentary), and queryable data readiness for future chatbot retrieval. This is a current-release checklist deliverable; actual chatbot integration is a future item below. See §L.29.3 and SM-INGEST-63 in the current repair candidate [PR #19](https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05/pull/19). The target is publication before December 25; no claim of completed ingestion or build.

## 1. Ordinary Form (Novus Ordo) comparative missal

**Tracking:** [Issue #20](https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05/issues/20). **Target:** After release.

- Preserve the 1962 calendar, Mass text and reader as the authoritative existing experience.
- For the selected civil day, show the corresponding Ordinary Form feast, season or observance, and explain differences when calendars, rank or local observances diverge. Support region and lectionary year/cycle as applicable; document source methodology and provenance.
- At corresponding stations, show Ordinary Form day-specific Scripture citations (readings, psalms, Gospel, and identifiable scriptural propers/antiphons). Permit direct lookup in validated Vulgate and Douay–Rheims sources; distinguish Scripture lookup from the official modern liturgical translation.
- Add an optional checkbox in the Mass view tray: **Compare with Ordinary Form**. When enabled, place contextual callouts at corresponding Mass sections for both variations specific to the selected day and structural differences in the Ordo. Reuse existing Mass Reference comparative commentary where appropriate; distinguish editorial/contextual analysis from rubrical sources and actual liturgical text.
- Do not reproduce copyrighted modern Missal/Lectionary wording or the protected text of the modern Ordo without verified permission. Use citations, original editorial commentary, links to authoritative materials, and rights-cleared Scripture text. Offline-first; source and licensing records for every dataset.
- Acceptance: comparisons correctly track day, calendar and year; show selectively without changing the main Mass text; users can switch off callouts, follow scriptural citations, and navigate between relevant sections and Reference.

## 2. Traditional Latin devotional prayer companion

**Target:** After release. **Initial scope:** Stations of the Cross, Rosary, Salve Regina (Hail Holy Queen), and associated traditional Latin prayers.

- Add the traditional fourteen Stations of the Cross (Via Crucis) in Latin, with navigation through the stations in order; include a rights-cleared traditional English counterpart and verified source/edition. Keep the devotional sequence distinct from the liturgical Mass subway rail.
- Add the Latin Rosary with mysteries and decade-by-decade navigation, including Joyful, Sorrowful, Glorious and optional Luminous mysteries with their historical distinction made clear. Include the customary introductory, decade and concluding prayers, including Pater noster, Ave Maria, Gloria Patri, Credo/Apostles' Creed and Salve Regina as applicable.
- Add a searchable traditional prayer collection featuring Salve Regina, and other suitable traditional Latin devotions as the catalogue is reviewed (e.g. Angelus, Regina caeli, Memorare, Anima Christi). These are proposed extensions, not an exhaustive or fixed content list.
- Reuse the existing bilingual reading, annotation, and text-to-speech surfaces where they support the language and devotional text correctly; do not promise Latin narration unless a suitable voice is actually verified.
- Retain a complete offline, navigable text experience. Verify source editions, public-domain/permission status for every translation and any images, textual accuracy, Latin typography, and the traditional devotional variants. Label devotional material separately from liturgical texts.
- Acceptance: users can open either devotion, complete it without network, navigate forward/back, and find Salve Regina and the other approved prayers independently; no placeholders or incomplete devotional sequence.

## 3. Exegetical workbook — active discovery of nearby vectors

**Target:** Post-release. Dependency: complete, rights-cleared source, commentary, graph and vector ingestion (including the 63 outstanding library works); this is a user-facing application of that underlying retrieval foundation.

- In the workbook, actively surface semantically nearby passages, scriptural parallels, interpretive nuclei, source commentary and related editorial commentary as the reader moves through Scripture, liturgy or a library work, selects a passage, or develops a note/homily. Do not require the user to formulate a separate search each time.
- Use the existing shared graph/vector retrieval and evidence-bearing contextual grouping: candidate similarity, actual graph connections and source provenance, distinguish direct scriptural citation from a looser thematic or vector association. Source commentary and editorial synthesis remain visibly distinguishable and independently discoverable.
- Each surfaced association supplies a short evidence/why-bridge, source title/locator, and a direct jump to the full original passage or commentary. Permit expand, save, dismiss, annotate and add selected associations into a persistent exegetical workbook/journal. Preserve user agency, avoid intrusive or constantly shifting suggestions.
- Give the chatbot the same evidence-bearing retrieval scope, including relevant historical commentary and original editorialization, with grounded citations/deep links; personal notes remain distinct from canonical sources.
- Optional Easter egg / exploratory mode: **ThinkPysanky 6DoF knowledge Knaveigator** (alternate working name **Crocodaisle**). Navigate the same semantic neighbourhood as a six-degrees-of-freedom spatial knowledge graph (three translation + three rotation axes); related nodes/edges and clusters derive from real data, vector proximity is not proof of a relationship, selectable nodes open their source, and the conventional workbook remains the primary accessible alternative. Evaluate mouse, keyboard and touch controls, motion comfort, performance and reduced-motion behavior. Naming, visual treatment and the interaction model are future design work.
- Acceptance: nearby suggestions change meaningfully with passage/note context, citations resolve and opens/saves retain anchor identity; source/editorial/user content remain distinct; a chatbot answer grounded in surfaced evidence returns verifiable citations; optional spatial exploration uses the same real data without modifying the underlying graph.

## 4. Source-grounded chatbot integration for the complete library

**Target:** Post-release. The Christmas release prepares complete, rights-cleared work and commentary data in graph and vector form; it does not have to implement this chatbot feature.

- Connect the companion's existing retrieval interface to installed licensed library packs and graph/vector indexes, with explicit work, edition, source and authority scope.
- Retrieve and expand actual evidence, provide stable source citations and deep links to the reader; distinguish historical commentary from newly authored editorial commentary and express uncertainty rather than inventing attribution.
- Verify meaningful questions across works using actual source evidence, respecting free/paid access. Reuse the same retrieval foundation for the Exegetical Workbook (item 3).

## 5. ZIM archives, including the compound embedding ZIM

**Requested:** Robin, 2026-12-24. **Target:** After release. Must not delay or change the current release.

- Add ZIM, the openZIM/Kiwix offline archive format, to the app: open and read `.zim` archives offline.
- Include Robin's own **compound embedding ZIM**: one ZIM that carries its text together with the search data for that text, so passages can be found and connected without building an index on the reader's device.
- **Existing definition to reuse, not reinvent:** EnZIME's roadmap row "ZIMs that carry their own search index" ([ROADMAP.md, Phase 1b](https://github.com/rebots-online/EnZIME-AI-Studio-Desktop-3dec2026/blob/d9165c9933c9f86c68ab6cfdf7b7cff28d73c217/ROADMAP.md)) and its proposed design ([ARCHITECTURE_KNOWLEDGE_LAYER.md](https://github.com/rebots-online/EnZIME-AI-Studio-Desktop-3dec2026/blob/d9165c9933c9f86c68ab6cfdf7b7cff28d73c217/DOCS/ARCHITECTURE_KNOWLEDGE_LAYER.md)). Neither uses the name "compound embedding ZIM"; treating them as the same thing is a reading to confirm.
- Already decided by Robin there (2026-12-22 and 2026-12-24): a ZIM can hold embeddings for each passage, from one or several models, and a graph of subject–relation–object triples; these can sit inside the ZIM, in a sidecar file beside it, or both; they are optional, and a ZIM without them opens and works normally; ZIMs made elsewhere can be rewritten to include them, subject to their licence terms for modified copies.
- Still to be defined: the entry and sidecar format (the EnZIME layout is proposed, not in force); which embedding model or models, and how a ZIM built with one is read by an app using another; and how SanctissiMissa library works map to ZIMs.
- Starting point today: the shared `mba.robin` storage code already accepts a `zim` bucket (`src/core/storage/sharedAssets.ts`), but this app has no ZIM reader or writer. Under the existing design, public archives may be shared between apps while paid book packages stay private to the app.
- Related: the exegetical workbook (item 3) and the chatbot's retrieval (item 4) could use the same embeddings and graph.

## Change control

Roadmap items are future additions, not acceptance of unverified source changes or a reason to delay the current release. Maintain this file as the shared project-level list; preserve the history, link tracking issues where created, and only change status based on evidence.
