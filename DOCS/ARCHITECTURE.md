# SanctissiMissa — Authoritative Architecture

> **Current code snapshot — 2026-09-18.** Published on `master` at
> `047374b47124b57e3db2e0866bbfcc8607bb4170`, with the exact source tree of
> local merge `f65f848` (implementation `448a6ab`, upstream `3021d44`;
> package version `1.55.28490`). This snapshot and §7.8
> distinguish implemented behavior from retained target contracts. Historical
> “shipped”, “verified” and phase labels below are dated records, not evidence
> that all planned entities exist or that this revision passed device acceptance.
> This reconciliation documents existing code; it does not approve new features
> or record operator signoff under `CLAUDE.md`.

| Area | Present in the reviewed source | Remaining boundary |
|---|---|---|
| Shell and reading | React 18 / Vite 6 shell; Holy Mass map, Missal Reader, calendar, Office, Scripture, journal, homily planner, annotations, Settings and About. Mass/Office/Bible share `SectionReader`. | `SubwayMap` now has only Mass content; the former Missa/Scriptura/Horæ selector and alternate map routes were removed. |
| Corpus | `CorpusDb` runs sql.js against the same corpus bytes on every platform. Web fetches `/missal.db`; native `load_corpus` returns `tauri::ipc::Response` from `include_bytes!`. | Android Play Asset Delivery described in decision 18 is a target, not the active native loader. This checkout has no provisioned `assets/missal.db`. |
| User data | `src/core/accompaniment/store.ts` implements the separate SQLite sidecar. CKEditor-backed `AccompanimentEditor` uses `body_html`; journal and homily views are present. | Lore tables do not establish that Companion retrieval or memory distillation is integrated. |
| Companion | Shared `CompanionModelsProvider`, explicit preparation, native llama.cpp and browser WebLLM providers, actual progress, authored recovery messages; details in §7.8. | Real Qwen cold-load/reply on the Z Fold, Rust compilation and browser visual acceptance were not completed in this checkout. |
| Guidance | Persistent orientation offer, six authored steps, real DOM highlighting and user-triggered activation; ready Companion receives visible-control context and can explain/highlight. | Generated explanations are requested with “Ask Companion to explain”; the tour does not automatically generate narration for every step. |
| Diagnostics | App-global console/error/fetch/IPC recorder; Settings opens a floating/dockable viewer with filters, pause, copy and JSONL export. | Native library stderr is not captured. Fetch events end at response headers; download byte progress is recorded separately. |
| Library and commerce | Catalogue/provisioning data and LS/RevenueCat contracts are tracked. | No runtime Bookstore/Chant/Reference rail routes or RevenueCat SDK integration in the current shell; server provisioning is not app delivery. |
| Release | Existing version stamp retained from upstream; release scripts remain the release path. | This source merge creates no APK/AppImage or deployment. LFS payload retrieval failed during checkout; source verification does not qualify historical release binaries. |

> **Current Library/Bookstore/Chant/Reference contract — 2026-09-13 (LS-1).**
> The inherited document mixes shipped behavior with pending designs. The audit
> confirmed Haydock commentary and shared reader foundations; it did **not** find
> a working Bookstore/download/entitlement flow or the four requested sidebar
> destinations. Do not read historical architecture prose as proof of delivery.
>
> The adopted [Library and study architecture](ARCHITECTURE/library-study-20260913.md),
> [bookstore service contract](ARCHITECTURE/bookstore-service-20260913.md), and
> [chant/reference contract](ARCHITECTURE/chant-reference-20260913.md) now govern
> this feature wave. [CHECKLIST stanza LS](../CHECKLIST.md#stanza-ls--library-bookstore-chant-and-mass-reference)
> contains the complete GLM execution contract; all 21 tasks begin pending.
> Five exported Stitch screens are frozen under `LIBS/UI/STITCH/sanctissimissa-library-20260913/`.
> The preliminary catalogue has 61 works, eight prayer/collection proposals and
> seven bundle proposals, all candidates pending exact-edition rights review.
>
> LS supersedes conflicting BQ/BU.2 instructions: Haydock and personal study tools
> stay free; paid editions use stable edition entitlements and a single RevenueCat
> controller; permanent ownership survives subscription expiry; missing merchant
> configuration denies new paid access. The launch package is signed JSON; the
> old mandatory corpus SQLite split is not an LS prerequisite. The rest of this
> master remains an inherited contract/audit trail, not a newly reverified release.

> **About media montage & derivative-attribution contract — 2026-09-15 (AM-1).**
> Co-active with LS-1; touches only the About surface and `content/` enumeration.
> The adopted [About media architecture](ARCHITECTURE/about-media-20260915.md) governs
> this wave: build-time enumeration of backstory media in `content/`
> (`ABOUT_MEDIA`, zero-code-change drop-in), `planMediaMounts` regular spacing with
> right-first alternating floats and text reflow, an `AboutLightbox` overlay
> (hover-lift inline; click/tap opens; zoom/pan, arrows, Esc), and the
> derivative-corpus attribution rewording (AboutView metadata line, Kiss
> acknowledgement, license paragraph). Stitch screen
> `dd4c40efd3ee4d2ab5079ceea8fbdc09` is frozen under
> `LIBS/UI/STITCH/sanctissimissa-about-20260915/`.
> [CHECKLIST stanza AM](../CHECKLIST.md#stanza-am--about-media-montage--derivative-attribution)
> carries the execution contract.

**Status:** current master contract, with inherited release history · **Supersedes:** `DOCS/ARCHITECTURE/StAndroidsMissal-v1.md` (retained as the v0.1 historical record) · **Identifier:** `mba.robin.sanctissimissa` · **Version string:** one string across `package.json` / `src-tauri/tauri.conf.json` / `src-tauri/Cargo.toml`

## 1. Overview

**Fork boundary:** SanctissiMissa is the active, distinct application established
by `009aedd8` on 2026-09-04; StAndroidsMissal is frozen. The active slug is
`sanctissimissa`. Earlier product names, release filenames and observations below
are historical provenance; inherited functional contracts continue where the
current contract retains them. The
[FI identity contract](ARCHITECTURE/sanctissimissa-v1.40.21223-fork-identity-20260913.md)
defines the fork identity and migration behavior.

SanctissiMissa renders the Traditional Latin Mass and Divine Office as a navigable subway map. The liturgical corpus is László Kiss' Divinum Officium flat-text tree, **provisioned locally under `VENDORED/`** and re-realized at ingest time as a graph + vector SQLite database (`assets/missal.db`) consumed identically on web and native (Tauri 2). The original fork checkpoint excluded large corpus and release outputs from Git; current release policy restores root `dist/` with Forgejo LFS for binaries while corpus inputs remain locally provisioned. The inherited v0.2 wave added, on top of the shipped v0.1 surfaces: corpus sovereignty (Phase 0, shipped), reader/navigation fixes (A, shipped), the full Ordinary + Divine Office texts (B), subway-map lore callouts (C), a sync-ready user-data sidecar with homily-planner/journal (D), a 6-family × light/dark theme system (E), print/export/share (F), and a modular RevenueCat-authoritative entitlement layer (G).

Requirements source: the operator plan `~/.windsurf/plans/missal-vendor-reader-planner-d2d153.md` (phases quoted per-task in `CHECKLIST.md`).

## 2. Source documents

- `README.md` — product intent, platforms.
- `~/.windsurf/plans/missal-vendor-reader-planner-d2d153.md` — the v0.2 requirements plan (Phases 0, A–G).
- `DOCS/ARCHITECTURE/StAndroidsMissal-v1.md` — frozen v0.1 entity table and inherited decisions 1–7; current identity is defined above.
- `DOCS/CORPUS-SCHEMA.md` — DO flat-text format, directive grammar, gap-fill policy, `missal.db` schema.
- `DOCS/CORPUS-FILL-LOG.md` — regenerated fill audit (2,595 fills at last ingest).
- `LOGS/pr2-6jul2026.md` — session transcript in which Phase 0/A/B1 landed.
- `VENDORED/*/PROVENANCE.md` — upstream pins for divinum-officium, vulgate-clementina, douay-rheims.

## 3. UI Design Reference

**Phase 0.5 (Stitch elucidation) — documented skip.** This is a brownfield product whose design system is the shipped application itself (parchment skeuomorphic base, rail nav, seasonal accent theming, SVG subway idiom). The operator supplied the new surfaces' design intent directly and in detail in the plan file (hover lore callouts C3, calendar indicators D2, theme-painting D4, split-pane editor D6, six named theme families E2) — treated as the operator carve-out design source. New v0.2 surfaces extend existing screens rather than introduce novel journeys. If any C/D/E surface proves visually ambiguous during CODE, iterate back to a Stitch pass under `LIBS/UI/STITCH/` before improvising.

## 4. Architectural decisions

Decisions 1–7 are inherited verbatim from v0.1 (`StAndroidsMissal-v1.md § Decisions`) and remain binding: (1) one query layer everywhere — the collinear rule; (2) directives become edges; (3) commune gap-fill non-inverted; (4) deterministic offline embeddings, model-agnostic table; (5) Latin normative; (6) no placeholder data; (7) one version string.

8. **Corpus sovereignty (shipped, Phase 0).** The entire divinum-officium repo is snapshot into `VENDORED/divinum-officium/` (no `.git`, no upstream tracking); scripture fallbacks in `VENDORED/vulgate-clementina/` + `VENDORED/douay-rheims/`. No build path references outside the repo. Alternative rejected: submodule / external HelloWord db (upstream mercy, offline break).
9. **Generation never breaks (shipped, V0.7).** Broken directives resolve through a fixed chain — same section elsewhere → `vide` Commune → vendored scripture by parsed citation → marked placeholder — every fill logged to `DOCS/CORPUS-FILL-LOG.md`, `meta.filled` on the node.
10. **Two-plane memory.** `missal.db` is canonical, read-only, regenerated only by ingest. All user data lives in a **separate sidecar SQLite** (`SidecarDb`) whose every row carries `id` (uuid) / `device_id` / `updated_at` / `deleted_at` (tombstone) so multi-device + parish-group sync can be layered on without schema change. The two planes never mix; the sidecar never stores corpus text, only `nodeKey`/liturgical-key anchors.
11. **Liturgical-key anchoring for recyclable content.** Homilies anchor to the *liturgical* key (`weekKey` or `Sancti/MM-DD` feast key), not the civil date, with optional per-year overlay rows (`year` column; `year IS NULL` = the base homily). Content recycles annually by construction.
12. **One shared bilingual renderer.** `SectionReader` (extracted from `ReaderView`) renders `ReaderEntry[]` for both Mass and Office modes — annotations, selection menu, and exegesis machinery are written once.
13. **Semantic theme tokens.** All component CSS consumes semantic tokens (`--surface`, `--surface-2`, `--ink`, `--ink-soft`, `--accent`, `--pane-latin-bg`, `--pane-english-bg`, `--rail-bg`, `--card-border`); a theme is a `data-theme` (family) + `data-mode` (light|dark) pair on `<html>`; the seasonal liturgical accent (`data-color`) stays orthogonal. The optional Frosted glass checkbox adds independent `data-glass` material to every palette (GL contract); Slate/Minimal replace the old glass family labels and migrate existing preferences. Eight families × two modes = sixteen cells as pure token blocks — every family declares its core palette in BOTH modes (`html[data-theme='X']` light, `html[data-theme='X'][data-mode='dark']` dark), with mode-level element tokens shared in one dark block; the full contract and matrix live in `DOCS/THEMES.md` and are enforced by `tests/themes.test.ts` (`sanctissimissa` is the Sanctissimissa-template-derived card family, §7.7; `retro-terminal` replaced `neo-brutalist`, legacy id migrates via `LEGACY_FAMILY_ALIASES`).
14. **Lore is hand-authored data, not fetched.** Station/line lore ships as a typed constant module (`stationLore.ts`); no network, no LLM in this phase (decision 6 applies — no fabricated liturgical claims at runtime).
15. **Entitlements: RevenueCat authoritative, gates are data.** The client asks only RevenueCat (key via `VITE_REVENUECAT_API_KEY`, never hardcoded); BTCPay/WooCommerce sync *into* RevenueCat via a server-side bridge specified in `DOCS/ENTITLEMENT-SYNC.md` (interface spec; separate deployable, not this repo's code). `FEATURE_GATES` maps feature → required entitlement or `null` (ungated); v0.2 ships all-`null` (G3) so deciding tiers later edits one map.
16. **Deep links are URL params, parsed once at boot.** `?view=&date=&section=&quote=` — `parseDeepLink` feeds initial App state; share payloads embed the same URL.
17. **The map is ever-present (shipped 2026-07-11, Phase M).** HelloWord's defining affordance — a persistent subway strip at the top of the app so the user always knows *where in the Mass they are* — is a first-class shell element (`MapStrip`), not a view. One `MASS_ORDO` model, two projections: the full vertical map (the `map` view) and the compact horizontal strip (every other view; suppressed where a view already displays its own map — the full-map view, and the office view while its side loop is visible ≥981px). Position tracking is HelloWord's mechanism (IntersectionObserver over the reader's `data-section` anchors, asymmetric reading band, programmatic-scroll guard, index-based past/active/future); theming is ours (`--line-catechumens`/`--line-faithful`/`--line-office` segments, propers as interchange rings in the day's `--accent`). The Office receives the same treatment (novel — HelloWord had none): the eight-hour cursus as the strip in the office view. Hover/focus on any station or hour opens `MapFlyout`: dual-language incipit of the day's real text (English-missing explicitly flagged), a hand-authored one-breath description (`STATION_INFO`/`HOUR_INFO`), and a planned-media slot (inventory: `DOCS/MEDIA-PLAN.md`; flagged until the asset ships — decision 6 applies). Ferial Mass delegation is data-layer policy: `massTextsForDay` says the week's Sunday Mass ("de Dominica praecedenti") when a Tempora feria file carries no Mass sections, rows keeping their true sourcePath.

18. **Corpus delivery is platform-tiered — Android fast-follows (operator, 2026-07-14).** The interpretive layer grew `missal.db` to ~193 MB, at/over Play's AAB base-module download ceiling. Resolution: **desktop** keeps `include_bytes!` (no store limits); **web/PWA** keeps lazy `fetch('/missal.db')`; **Android (Play)** stops embedding — the corpus ships as a Play Asset Delivery asset pack `corpus_pack` with `deliveryType fastFollow` (install completes immediately; the pack streams automatically right after). Android `load_corpus` resolves through a chain: (1) `AssetPackManager.getPackLocation('corpus_pack')` file path once delivered; (2) while fast-follow is still downloading, the existing corpus-loading splash shows pack download progress (AssetPackStateUpdateListener events bridged to the frontend); (3) sideload/F-Droid builds (no Play services) keep today's `include_bytes!` path via a build flag (`SAM_EMBED_CORPUS=1`, the non-Play default — mirrors B-8's build-time-exclusion pattern). One `CorpusPackPlugin` (Kotlin) owns all Play-side pack logic; the Rust `load_corpus` command gains a cfg-gated Android branch that reads the resolved path. The collinear rule is untouched — sql.js still consumes identical bytes everywhere; only byte *transport* differs per platform, exactly as `loadCorpus.ts` already isolates. Decision 19 further shrinks the base pack: the interpretive layer leaves `missal.db` entirely.

19. **Module system — modular by design, premium-gated with a free sample (operator, 2026-07-14).** The app is a host shell + **module registry**. A `Module` = `{ id, kind: 'content' | 'feature', title, railIcon?, entitlement: string | null, delivery: 'builtin' | 'asset-pack' | 'download', version }`. **Content modules** are additional SQLite databases in the *same* graph schema, attached into query scope via `CorpusDb.attachModule(id, bytes)` — the commentary sources leave the base `missal.db` (splitting it back to ~140 MB) and become the first modules: **complete Haydock ships FREE as the sample module** (the canonical DR companion — the free app remains a whole commentary Bible; amendable by operator), Catena Aurea + the 13-source PD roadmap gate on the **`study_library`** entitlement. Future content modules: Gregorian chant notation, Liber Usualis ↔ Mass alignment, per-source patristics/doctors. **Feature modules** are lazily-loaded route components registered into `NAV` — the rail has room for their icons. Roadmap (recorded, not this wave): Publishing Desk (article authoring — journaling's rich-text + the vector reference store behind a writing surface), Latin lessons/translator, choir photo/video post-production, altar-server training. Gating stays pure data (B-1/B-4): `MODULE_GATES: Record<ModuleId, string | null>` reads RC only; free-sample = `null` gate (content-level trial, no expiry — consistent with the trial-is-a-client-side-cap doctrine, no time bombs). Delivery per platform: Play = on-demand asset packs (base corpus stays fast-follow per decision 18); web/desktop/sideload = CC12-stamped versioned downloads from sanctissimissa.robin.mba, cached (web IndexedDB/OPFS; desktop app-data). Charging is for the *integration* (verse-keyed alignment, graph + vector surfacing, offline packaging), never for the public-domain texts themselves — Priority Zero optics are load-bearing. **Portability mandate (operator, 2026-07-14):** this module system is the evolution/practice run for the same capability at the core of **EnZIME** and similar hosts — the registry, gating map, attach mechanism, and delivery plumbing must be host-agnostic (no missal-specific imports in the module core; the host supplies the registry contents), so the whole layer lifts into sibling products unchanged.

20. **Interpretive nuclei are a lossless ordering grammar for vector abundance, never a separate result list or a manual-tag prerequisite (operator, 2026-07-14).** Every user-facing free-text similarity operation first retains its complete requested candidate horizon (`candidateK`, default 64), makes each hit atomic with `bestClause`, and obtains the nearest nucleus clauses through `CorpusDb.interpretiveNucleiForText`. Each candidate is assigned to its most-affine nucleus and receives `contextScore = 0.7 * queryScore + 0.3 * nucleusAffinity`; key-ascending ties are stable. The UI shows at most five context-ordered nucleus groups with at most three representative hits each, then an expandable **Further associations** tail containing every remaining candidate in descending `contextScore`. The completeness invariant is binding: every raw candidate appears exactly once in either a representative slot or the tail; nucleation reorders and explains but never filters. If no nucleus exists, the same complete set falls back to existing concept grouping. Haydock's whole-commentary embeddings provide the first coarse nucleus shortlist; `bestClause` makes each nucleus an atomic, quotable unit carrying `COMMENTS_ON` verse anchors and inherited `INSTANCE_OF` concepts. Manual theme tags remain optional curation/override; no meaning, connection, theme-surfacing, grouping, or long-tail path waits for manual classification. The API operates over the active corpus/module query scope so decision 19's free Haydock module preserves the substrate after the commentary split.

21. **Catholic lore is multi-source and edition-rights-specific; authority is a visible facet, not a relevance multiplier (operator, 2026-07-14).** Nucleus-capable modules may declare `authorityKind: 'scriptural-commentary' | 'catechesis' | 'magisterium' | 'patristics' | 'scholastic-theology' | 'spiritual-classic' | 'encyclopedic'`. Semantic context orders results; the UI displays and filters authority/source chips but never collapses ecclesial authority into a scalar score. Every source ships an exact-edition `NucleusSourceManifest` recording work/edition/translation dates, languages, translator/editor, publication place, rights basis, provenance URL, and checksum. Immediate public-domain seed candidates are the 1833 Donovan *Roman Catechism* scan, Baltimore Catechism Nos. 1–4, pre-1931 U.S. editions of the *Catholic Encyclopedia* and English Dominican *Summa*, and nineteenth-century ANF/NPNF translations. Denzinger's 1911 Latin edition and historical papal/council act editions enter only after jurisdiction/edition review. Modern Vatican portal texts and translations remain link-only unless separately licensed: ancient authorship or magisterial status does not make a modern edition or translation reusable. Historical bulls, conciliar decrees, `Acta Sanctae Sedis`, and early `Acta Apostolicae Sedis` are first-class roadmap material through qualifying old editions or newly prepared transcriptions of source-language text, with modern translations never silently substituted.

22. **Org namespace & the common-storage plane (operator, 2026-09-09).** `.env` names the app's namespace (`VITE_APP_NAMESPACE`, default the identifier `mba.robin.sanctissimissa`) and sets the storage-scope toggle (`VITE_STORAGE_SCOPE`: `common` = org-shared `mba.robin`, `app` = app-private). LLM models (§7.6 Companion) and corpus/module caches (decision 19) store under the resolved root so sibling apps download them ONCE org-wide instead of per app. Capability caps the toggle: web (origin-scoped) and mobile (sandboxed) always degrade to app-private; the desktop shell resolves `<parent(app_data_dir)>/<root>`. **The choice is frozen at build time** — vite `define` bakes the `.env` pair into the bundle (`__SAM_BUILD_STORAGE__`); there is no runtime discretion to flip scope. The toggle exists for namespaces that cannot or will not share (joint production keys). Contract + resolution table: `DOCS/STORAGE-NAMESPACE.md`; org-wide convention: `~/Admin-Manual/DOCS/TOOLING_CONVENTIONS/org-namespace-storage.md` (this contract governs SanctissiMissa; the frozen predecessor keeps its historical identity). Sidecar persistence honors it via the `scopeDir` IPC param with legacy-sidecar fallback; `src/core/storage/root.ts` is the single resolver. LLM weights under this plane are **content-addressed** — store layout `models/sha256/<sha256-of-gguf>/<file>` keyed by the artifact's SHA256 — so every `mba.robin.*` sibling app (`enzime`, `natally`, `kintsugi`, `helloword`, …) converges on the same bytes and a model downloads once org-wide, never per app; the model registry never keys storage by per-app path. The Android cross-app sharing mechanism (public media dir vs `android:sharedUserId` vs signature-permission provider) is the one open decision in this plane — the Android engine task is gated on it (workflow `DOCS/WORKFLOWS/workflow_LS-companion-20260916.md`, risks row 1). **Resolved 2026-09-17 by decision 23 / guide §14.2: SAF user-selected library + optional installed library-provider app + `BlobStoreManager` for immutable blobs; never `sharedUserId`, unrestricted storage permissions, raw `/sdcard`, or assumed access to another app's sandbox.**
23. **Companion engine plane re-baseline — the org-wide chatbot guide governs (operator, 2026-09-17).** `DOCS/CHATBOT_SPECS/Edge_Mobile_Web_LLM_Runners_and_Tauri_2_Strategy_Natally_2026-09-17.md` is the standard organization-wide chatbot guide and the sole authority for the Companion runner layer. The module is the **stable, model-neutral contract** (runner ABI + capability broker + model manager + knowledge services + control plane); engines are **replaceable providers selected from observed capabilities** — never a particular llama.cpp fork, model family, or browser package (guide §11). This supersedes the 2026-09-16 engine roster in §7.6 (TurboQuant-on-every-platform, WebGPU-WGSL-first): TurboQuant is a **KV-cache-compression capability negotiated per runner**, not the application ABI and not a near-term deliverable. The dependable baseline (guide §10 Phase 1) is a **native llama.cpp/`atomic-llama-cpp-turboquant` provider** behind the Tauri 2 Rust command/event bridge on desktop and Android — installed builds must **not require WebGPU** (the Linux AppImage's WebKitGTK webview has none) — plus a **WebLLM worker provider** for browser/PWA and a **CPU/WASM fallback** (`turboquant-wasm`, relaxed-SIMD floor) for low-end or unsupported devices. Models are chosen by a **model picker** (operator directive 2026-09-17: no preview/mock/placeholder engine surface) fed by the Atomic Chat catalogs fused with live `probe()` truth: an automatic qualified default for ordinary users ("no questions about CUDA or VRAM") plus manual selection with a download manager over the decision-22 content-addressed store completed per guide §13–15 (locks, leases, resolve-existing-first, resumable verified downloads, typed access locators). SanctissiMissa acceptance for any engine/model promotion is **retrieval quality and citation fidelity** on the liturgical corpus, not parameter count (guide §7: a specialized 4B–9B may beat a generic 27B for UX). Full contract: §7.8. CHECKLIST Stanza CP is re-derived 1:1 from §7.8; no engine code is written against this decision until the CP tasks carrying it are green.

## 5. Component diagram

```mermaid
graph TD
  subgraph build["Build time (Node)"]
    V[VENDORED/divinum-officium flat text] --> ING[scripts/ingest-corpus.mjs]
    VS[VENDORED vulgate + douay-rheims] --> SCR[scripts/scripture.mjs] --> ING
    DP[scripts/do-parse.mjs] --> ING
    LM[scripts/legacy-file-meta.json] --> ING
    ING --> DB[(assets/missal.db)]
    ING --> FL[DOCS/CORPUS-FILL-LOG.md]
    DB --> SY[scripts/sync-db.mjs] --> PUB[public/missal.db]
  end
  subgraph runtime["Runtime (web + Tauri, identical)"]
    LCB[loadCorpusBytes] --> CDB[CorpusDb sql.js]
    CDB --> RD[resolveDay]
    CMP[computus + precedence] --> RD
    RD --> APP[App shell]
    APP --> SM[SubwayMap] --> LC[LoreCallout]
    APP --> RV[ReaderView] --> SR[SectionReader]
    APP --> OV[OfficeView] --> SR
    OT[officeTexts.getOfficeTexts] --> OV
    APP --> CV[CalendarView]
    APP --> PV[PlannerView] --> HE[HomilyEditor]
    APP --> MP[MeaningPanel]
    SDB[(SidecarDb user data)] --> RV & CV & PV & APP
    TH[themes.applyTheme] --> APP
    EX[exporters + shareLink] --> RV & OV
    ENT[entitlements.useEntitlement] --> APP
  end
  DB -.same bytes.-> LCB
```

## 6. Data flow (critical paths)

**Day resolution (unchanged, shipped):** ISO date → `computus.getWeekKey/getSeason` → `Tempora/<weekKey>` + `Sancti/MM-DD*` nodes → `precedence.resolveWinner` → `DayInfo` (cached per date, never pre-generated).

**Full-Mass reader (shipped, B1; amended M):** `massTextsForDay(db, day)` (propers via `CorpusDb.getMassTexts` with non-inverted commune fill, ferial→Sunday delegation) + `CorpusDb.getOrdoTexts()` (Ordinary) interleaved by `READER_ORDER` into `ReaderEntry[]`, seasonal chant-switch sections filtered by `stationActive`; station click → `App.onStation` → `focus {section, nonce}` → `ReaderView` scrolls its own container deterministically to the `data-section` anchor (`ORDO_STATION_SECTION` maps ordinary station ids → Ordo sections).

**Map-strip position sync (shipped, M):** reader `IntersectionObserver` (band `-20% 0px -65% 0px`, root = the scrolling `.content`, mute-guard around programmatic scrolls) → `onVisibleSection(anchor)` → `stationForAnchor` → `App.activeStation` → `MapStrip` past/active/future by index; strip/office-hour clicks flow the reverse way. Search-hit open (`onOpenKey`) navigates to the hit's source day: Sancti → month-day, Tempora → `dateForWeekKey` inversion, Horas → office view at the named hour.

**Office assembly (B2):** `getOfficeTexts(db, day, hourId)` picks the day's `Horas/` file (`Horas/<winner.key>` else `Horas/<temporaPath>`), pulls its real stored sections via `CorpusDb.getFileSections` (commune fallback via `communeOf`), and orders/filters them through `HOUR_SECTION_PATTERNS[hourId]` (regex slot plans over the ingested DO section names — `Ant Laudes`, `Capitulum Nona`, `Lectio1..9`, …) → `ReaderEntry[]` → `SectionReader`. v0.2 renders every real section the corpus carries per hour; full DO-engine hour construction (psalm schema per weekday/rank) is backlog (§10).

**Sidecar write path (D):** UI mutation → `SidecarDb` upsert (uuid, `device_id`, `updated_at=now ISO`, tombstone delete) → debounced `persist()` (web: IndexedDB blob `sidecar.db`; Tauri: `save_sidecar` command → app-data file).

**Share/deep link (F3):** selection → `buildShareUrl({view,date,section,quote})` → recipient loads app → `parseDeepLink(location.search)` → initial `view/date/focus` state + quote highlight.

## 7. Data model

**`assets/missal.db`** (canonical, read-only — full schema in `DOCS/CORPUS-SCHEMA.md`): `nodes(id, kind∈{file,section}, key, title, category, rank_class, rank_num, color, meta)` · `edges(src, dst, rel∈{HAS_SECTION,CROSS_REF,INCLUDES,EXPANDS}, meta)` · `text_blocks(node_id, section, latin, english)` · `embeddings(node_id, dim, vec int8[128])` · FTS5 `search(key, section, content)`.

**Sidecar `sidecar.db`** (user plane, `SIDECAR_SCHEMA_SQL`, all timestamps ISO-8601 UTC text):

```sql
CREATE TABLE IF NOT EXISTS annotations (
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  node_key TEXT NOT NULL, quote TEXT NOT NULL, note TEXT, color TEXT NOT NULL DEFAULT 'gold',
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS homilies (
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  liturgical_key TEXT NOT NULL, year INTEGER,           -- NULL = base (recyclable) homily
  title TEXT NOT NULL DEFAULT '', body_md TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'unstarted',             -- unstarted|in-progress|complete
  color TEXT, theme_span_id TEXT);
CREATE TABLE IF NOT EXISTS journal_entries (
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  liturgical_key TEXT NOT NULL, date TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
  body_md TEXT NOT NULL DEFAULT '', anchors TEXT NOT NULL DEFAULT '[]');  -- JSON array of nodeKey/verse-ref strings
CREATE TABLE IF NOT EXISTS theme_spans (
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  label TEXT NOT NULL, color TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  cadence TEXT NOT NULL DEFAULT 'weekly');               -- daily|weekly
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY, device_id TEXT NOT NULL, updated_at TEXT NOT NULL, value TEXT NOT NULL);
```

Settings keys used: `mode` (`priest`|`laity`), `theme.family`, `theme.mode`, `massForm` (`lecta`|`cantata`|`sollemnis`), `roleLens` (`celebrant`|`diaconus`|`subdiaconus`|`ministri`|`laity`|`none`), `rubrics.visible` (`1`|`0`), `type.face`, `type.size`.

## 7.5 Office-generation plane (v0.3 — the product core; supersedes decision 7's interim scope)

**Mandate (operator, 2026-07-06):** the app generates the **complete Divine Office** — all eight hours, any date — exactly as Divinum Officium's engine reckons it. HelloWord was the Mass-only proof of concept; this product completes it. Nothing office-generation-related is "out of scope"; the interim `HOUR_SECTION_PATTERNS` assembly (P-B rows above) remains only as the already-specified fallback layer under the engine.

**Ingest v3 adds these tables to `missal.db`** (formats verified against the vendored tree 2026-07-06; a live normalization demo produced 257 psalm-schema rows, 24 nocturn versicles, 3,427 skeleton lines across 411 sections, 22 seasonal rows):

```sql
CREATE TABLE office_psalm_schema (   -- from Psalterium/Psalmi/Psalmi {major,matutinum,minor}.txt
  day_key TEXT NOT NULL,             -- 'Day0'(Sun)..'Day6'(Sat)
  hour TEXT NOT NULL,                -- 'Matutinum','Laudes1','Laudes2','Prima','Tertia','Sexta','Nona','Vespera','Completorium'
  nocturn INTEGER,                   -- Matins 1..3, else NULL
  slot_ord INTEGER NOT NULL,
  antiphon_la TEXT, antiphon_en TEXT,
  psalm_ref TEXT NOT NULL,           -- '92', '9(2-11)', '118(33-48)'
  festal_bracket INTEGER NOT NULL DEFAULT 0);  -- bracketed = displaced on feasts
CREATE TABLE office_nocturn_versicle (day_key TEXT, nocturn INTEGER, versicle_la TEXT, response_la TEXT, versicle_en TEXT, response_en TEXT);
CREATE TABLE office_skeleton (       -- from Psalterium/Special/{Matutinum,Major,Minor,Prima} Special.txt + Preces.txt
  hour_file TEXT NOT NULL, section TEXT NOT NULL, ord INTEGER NOT NULL,
  line TEXT NOT NULL,                -- verbatim: text, or @/&/$ directive, or (condition)
  is_directive INTEGER NOT NULL, is_condition INTEGER NOT NULL);
CREATE TABLE office_seasonal (kind TEXT NOT NULL, key TEXT NOT NULL, body_la TEXT, body_en TEXT);
  -- kind ∈ invitatory (SOURCE: 'Matutinum Special.txt' [Invit*] sections — NOT Major Special), marian_ant (Mariaant.txt), doxology (Doxologies.txt), benediction (Benedictions.txt)
CREATE TABLE role_rubrics (          -- DO-provided granularity ONLY (operator 2026-07-06): parsed from missa Ordo.txt '!' rubric prose
  section_key TEXT NOT NULL,         -- e.g. 'Ordo/Missae#Incensatio'
  form TEXT NOT NULL,                -- 'lecta' | 'sollemnis' | 'both'  (Cantata = derived display: sollemnis minus sacred-minister rows)
  role TEXT NOT NULL,                -- 'celebrant'|'diaconus'|'subdiaconus'|'ministri'|'all'
  ord INTEGER NOT NULL, latin TEXT, english TEXT,
  source_line TEXT NOT NULL);        -- provenance: 'Ordo.txt:62'
```

**Runtime engine:** `OfficeEngine` (`src/core/office/engine.ts`) — `buildHour(db: CorpusDb, day: DayInfo, hourId: string, opts: OfficeOpts): ReaderEntry[]`. Algorithm: (1) select the hour's skeleton sections; (2) evaluate `(condition)` lines against `{season, rank, weekday, rubricSet: '1960'}` (grammar: `sed rubrica …`, `si …`, day/season names — the vendored `(sed rubrica praedicatorum/cisterciensis/monastica)` branches are skipped: we fix rubricSet 1960/Romana); (3) resolve `@file:section[:xform]` / `&macro` / `$prayer` directives at generation time against the graph (same resolver contract as ingest, now runtime — `INCLUDES`/`EXPANDS` edges make targets queryable); (4) psalmody from `office_psalm_schema[day_key]` with festal displacement (feast propers/commune override bracketed slots; I-class = proper psalms where the Sancti file carries them); (5) seasonal layer: invitatory, hymn doxology, Paschal alleluia appendage, Marian antiphon at Compline (`office_seasonal`); (6) precedence/commemoration from the existing `resolveWinner` + occurring Sancti (commemoration = the commemorated office's antiphon+versicle+oratio after the day's collect; this rule also resolves the Octava-placeholder cluster in `DOCS/MISSING-REFERENCES.md` §1); (7) missing-text resolution per routes S→A→C below. Mass side reuses steps 2–3 to build the `role_rubrics`-aware rubric layer.

**Missing-primary-material resolution (operator policy, final priority):**
- **Route S (primary preferred):** scriptural text (explicit `!` citation or derivable — psalm number, lesson incipit) with one language held → counterpart **looked up** from Clementine Vulgate (la) / Douay-Rheims (en), both vendored, public domain.
- **Route A:** non-scriptural text present elsewhere in the DO tree → substitute; missing counterpart language → in-style ecclesiastical cross-translation (metre/constructions matched).
- **Route C:** Ordinary/euchology absent from DO → in-style our-licensed generation; neither language → two-step (our interpretation, then our translation of our interpretation). Licensing impediments anywhere also route here.
- All supplied text: `meta.translationSupplied`/`meta.filled`, rendered via tokens `--supplied-ink`/`--supplied-bg` (lighter ink, tinted bg, all 12 themes), provenance on hover, every fill in the fill log. Register: `DOCS/MISSING-REFERENCES.md` (166 distinct directives; 13,596 Latin-only + 263 English-only sections). Target after routes run: **0 shipped `textus deest`** (gauntlet O-16).

**Presentation tray** (`src/ui/TrayPanel.tsx`, slide-out on all views): theme family + light/dark (relocates ThemePicker), Mass-form toggle (lecta / cantata-derived / sollemnis), role lens (DO-provided roles only), rubrics on/off master toggle, typeface selection (bundled-local families: serif liturgical default + sans + dyslexia-friendly; no remote fonts) and font-size control — all persisted in sidecar `settings` (keys above), applied via `data-*` attrs/CSS vars. Gauntlet §Y binds.

## 7.6 Bible + Accompaniment plane (v0.4 — scripture, one-object sidecar, companion, parish edition)

**Mandate (operator, 2026-07-12):** promote the vendored Bibles to a first-class **Bible plane** — full reading experience, annotating journal, bible-study program with in-parish support materials, Chat-with-Bible, daily reading programming, Android home-screen widgetry — and unify all user-authored material into **one object**.

**Unification decision (supersedes the §7 `homilies`/`journal_entries`/`theme_spans` three-table split):** journaling, the priest's homily-management system, bible-study support materials, and parish newsletters/admin distribution materials (institutional edition) are **one object type** — the rich-text **Accompaniment** — differentially exposed. An accompaniment is optionally anchored to deep-linkable content (verse, section, day) and surfaced by *occurrence selectors*: fixed dates, moveable feasts (temporal week-keys), immovable feasts (MM-DD), seasons, free-form themes (the priest dreams up a theme and applies it arbitrarily; Commune classes and the concept taxonomy are autocomplete *suggestions*, never the domain), and non-liturgical recurrences (every-Wednesday class, First Fridays). Highlights/margin notes are lightweight accompaniments (the §7 `annotations` shape migrates in, old localStorage key preserved read-only). Provenance (`authored`/`generated`/`vendored`) is a field, not a filter on what may exist; generated parish materials are curated-and-reviewed before shipping, attributed as AI-assisted — live generation happens only in chat, where its nature is self-evident.

**Ingest Pass 4 — Bible corpus (`scripts/ingest-bible.mjs`, wired into `ingest-corpus.mjs`):** the two vendored Bibles land in the *existing* graph tables — nodes `book:Gen` / `chapter:Gen/1` / `verse:Gen/1/1` (kinds `book|chapter|verse`), `text_blocks` latin=Clementine Vulgate (`vul.tsv`) / english=Douay-Rheims (`EntireBible-DR.json`), edges `HAS_CHAPTER`/`HAS_VERSE`, verse FTS rows, verse-level embeddings (~35k × 128 int8). A 73-book mapping table (`BOOK_MAP`: DR JSON keys ↔ vul.tsv names/abbrevs ↔ canonical key) is the shared vocabulary. Liturgical sections gain **`CITES` edges** to verse ranges (from the existing citation parse), meta `{quality: 'exact'|'adapted'}`. **Normalization boundary:** displayed liturgical text stays verbatim — liturgical quotations are adapted (spliced verses, alleluias, Old-Latin psalter readings) and the prayed text is normative (Decision 5); but gap-filled scripture (`meta.filled`) becomes a verse *reference* instead of copied text — verbatim by construction, deduplicating storage and making every fill verse-traceable. New `missal.db` tables: `reading_plans(id, title, kind)` + `plan_day(plan_id, ord, verse_refs)` for daily reading programming (liturgical-year-aligned + canonical whole-Bible plans).

**Sidecar v2 (`SIDECAR_SCHEMA_SQL_V2`, SQLite via the already-loaded sql.js — the collinear rule extended to user data; platforms differ only in byte persistence: web OPFS/IndexedDB, Tauri app-data file, mirroring `loadCorpus.ts`):**

```sql
CREATE TABLE IF NOT EXISTS accompaniments (
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  title TEXT NOT NULL DEFAULT '', body_pm TEXT NOT NULL DEFAULT '',   -- legacy ProseMirror JSON (read-only since the 2026-09 CKEditor swap)
  body_html TEXT NOT NULL DEFAULT '',                                 -- rendered snapshot (share/print/export)
  anchors TEXT NOT NULL DEFAULT '[]',                                 -- JSON array of node keys ('verse:Gen/1/1','section:…') or []
  exposure TEXT NOT NULL,                    -- 'journal'|'homily'|'study'|'newsletter'
  provenance TEXT NOT NULL DEFAULT 'authored',  -- 'authored'|'generated'|'vendored'
  quote TEXT, color TEXT,                    -- lightweight highlight fields (annotation migration)
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS occurrences (     -- occurrence selectors, N per accompaniment
  id TEXT PRIMARY KEY, accompaniment_id TEXT NOT NULL, kind TEXT NOT NULL,
  -- kind ∈ date(iso) | temporal(weekKey) | sancti(mmdd) | season(name) | theme(free-form tag) | recurrence(rule)
  value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lore (            -- CompanionMemory layer 1: SOUL.md-style, user-visible AND user-editable
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL, updated_at TEXT NOT NULL,
  kind TEXT NOT NULL,                        -- 'journey'|'parish'|'persona'
  body_md TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sidecar_embeddings (  -- CompanionMemory layer 2: embedText (Decision 4, model-agnostic)
  ref_id TEXT PRIMARY KEY, dim INTEGER NOT NULL, vec BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS parish_profile (  -- institutional edition: header space / masthead
  key TEXT PRIMARY KEY, value TEXT NOT NULL);  -- name, logo(dataURI), letterhead, colors, address
CREATE TABLE IF NOT EXISTS reading_progress (plan_id TEXT NOT NULL, ord INTEGER NOT NULL, completed_at TEXT NOT NULL);
-- settings table carried over from §7 unchanged
```

**Resolution:** `accompanimentsForDay(db, sidecar, iso)` projects every selector kind onto a concrete date via the existing computus (`resolveDay`, `dateForWeekKey`) and recurrence evaluation; `forAnchor(nodeKey)` and theme/tag facets serve anchored and longitudinal queries.

**Deep links (address layer for shares, widgets, chat):** hash routes `#/verse/Gen/1/1` · `#/section/<path>#<name>` · `#/day/YYYY-MM-DD` · `#/acc/<id>` layered onto the existing history-based back-nav; the deployed web app (sanctissimissa.robin.mba) is the public resolver for shared links (`navigator.share`/copy: rendered snapshot + deep link to the primary source).

**Exposure surfaces:** `BibleView` (rail "Sacred Scripture": book/chapter navigation, bilingual verse reader on ReaderView patterns, selection → MeaningPanel unchanged, "appears in the liturgy" via CITES) · `JournalView` (date timeline) · `HomilyPlanner` (selector-projected planning calendar; "this Sunday's drafts") · `StudyBuilder` (class centroid: recurrence group + passage anchors + session materials; print stylesheet for handouts) · `NewsletterDesk` (**institutional entitlement only**: `anchors: []` + calendar selectors; outputs from `body_html` — print, email-ready HTML export, share link; `parish_profile` masthead). One rich-text editor for all: `AccompanimentEditor` (CKEditor 5, GPL build, via `src/ui/richtext/RichTextEditor.tsx`; **`body_html` is the source of truth**, `body_pm` is a legacy read-only column — every TipTap-era row already carried the HTML snapshot, so no migration).

**Companion (journey companion with lore memory; one engine contract across the app, own rail icon):** `IInferenceEngine` — `probe/init/generate/batchScore/kvStats/reset/close`; handles stay opaque (no GPUBuffer, native pointer or raw K/V tensor crosses the interface; KV cache is owned by the worker/GPU engine or native session — never shipped through postMessage or per-token IPC) — implemented by the reusable **`reusable-chatbot/`** module (Liturgibot is a consumer, not the owner; operator decision 2026-09-07, re-baselined 2026-09-16 — **that engine roster is superseded 2026-09-17 by decision 23 / §7.8 (org-wide chatbot guide): capability-negotiated replaceable providers, native llama.cpp + WebLLM + WASM as the Phase-1 baseline, TurboQuant demoted to a per-runner KV capability, model picker added**). Engines per §7.8.2. KV policy turbo3/turbo3 preferred (turbo4 fallback, turbo2 constrained); weight quant (Q4_K_M / TQ4_1S / Q6_K / Q8_0 / TQ3_1S) independent of KV format. Models are **selected** from the Atomic Chat catalogs (`rebots-online/atomic-chat-conf` recommended/staff-picks + `models/inference-profiles.json`; `rebots-online/atomic-chat-model-catalog`) fused with live `probe()` capability truth — never hardcoded — and their weights download **once** into the decision-22 org-common content-addressed store. **ChatView presentation (operator directive 2026-09-16):** the default surface is an **intercom-style badge ("porthole")** — persistent, low-chrome, animated in the kintsugi/natally house style with occasional idle gestures (signing with a cross, waving; `prefers-reduced-motion` reduces to static states) — expanding to a chat panel that is **fully dockable and resizeable** (dock left/right, floating, inline, fullscreen; mobile sheet). `HostedEngine` (metered proxy) remains a later tier. Read access to the full sidecar and corpus. Serves the end user (navigating, discussing a theme, evaluating over time how a theme has figured in their life as journaled) and the priest (examples/inspirations while writing, over his own past homilies + journal + commentary + the feast's liturgy). `CompanionMemory`: lore documents (distillation loop on idle/save, size-capped to E2B context, user-editable) + vector recall over `sidecar_embeddings` fused with theme/date facets. Context per turn: persona + lore + retrieved memories + current position + CITES links; replies cite deep links; saved insights become accompaniments (`provenance='generated'`).

**Entitlement vocabulary (I-3; RC per BILLING_CONVENTIONS B-1..B-6, one controller `has(entitlementId)`):** `companion_ondevice` (unlimited on-device) · `companion_hosted` (metered hosted, RC consumable/credits) · `institutional` (parish edition: NewsletterDesk + ParishProfile). Free trial = client-side cap on companion feature activation, no entitlement.

**Commentary reference layer:** Haydock (public-domain DR commentary) vendored at `VENDORED/haydock/` per the vendoring regime (provenance lock before assimilation), ingested as verse-keyed commentary blocks, rendered read-only in BibleView, insertable as `vendored` material in StudyBuilder.

**Android widget:** Kotlin `AppWidgetProvider` in `src-tauri/gen/android` — today's feast + daily reading refs, deep-link intent (hash route); data JSON maintained by the app + daily refresh. Web = PWA shortcuts; desktop skipped in v1.

## 7.7 Presentation & meaning plane (v0.5 — sanctissima theme, interleaved bilingual, similarity UX, Scripture Atlas, interpretive layer, journal sidecar workspace)

**Mandate (operator, 2026-07-14):** five coupled presentation/meaning upgrades — an alternate theme derived from `DOCS/Sanctissimissa-Template.html`; a mobile-usable interleaved bilingual layout with dual-language selection; vector similarity made *useful* (clause atomicity, relative-distance glyph, imagery grouping); meaning-first Scripture navigation (imagery/scenarios, Gospel parallels, differential sizing); and the Journal/Homily Management workspace per `DOCS/standroids-journal-sidecar-standalone.html` + the 2026-07-14 PRD (`DOCS/StAndroidsMissal-Additional-PRD-pieces_copilot_message_export_july_14_2026_1_50am.md`). Architected for parallel coder dispatch: one shared-file owner per wave (open question 8 amended below).

**Sanctissimissa theme family (extends decision 13):** `ThemeFamily` gains `'sanctissimissa'`. Background tokens retain the parchment framework (operator: keep the framework's background colouring); content surfaces render as **elevated white cards** (`--card`, `--card-shadow`, 12px radii), accordion section heads on the existing fold/unfold affordance, propers sections carry a gold left border + warm tint. New **liturgical text-role tokens consumed by every family**: `--rubric` (rubric red), `--dialogue-p` (priest/versicle voice), `--dialogue-s` (server/response voice). Line-prefix detection (`dialogueClass`, `src/core/text/dialogue.ts`) is rendering-level only — stored corpus text is never modified: `V.`/`℣.`/leading `P.` → dialogue-p; `R.`/`℟.`/leading `S.` → dialogue-s. Selectable alternate: `DEFAULT_FAMILY` stays `'skeuomorphic'`; both families ship light + dark. Fonts stay bundled-local (the template's Crimson-Pro feel = local serif stack bias, no remote fonts). The template's translation-popup idiom is already served by the shipped word-callout/echo grammar — not duplicated.

**Interleaved bilingual mode:** below 1100px (and later by user preference `reader.layout`), the two-pane grid is replaced by a single interleaved column rendered by the shared renderer `BilingualText` (`src/ui/BilingualText.tsx`, extracted from ReaderView's internal TextBlock; adopted by ReaderView, OfficeView-via-SectionReader when P-B lands, and BibleView at verse granularity): per aligned line *i* — Latin first (**bold**, `--ink`), its English beneath (indented 1.1em, italic, `--ink-faint`), then a gap before the next pair; NULL English → Latin-only row. The existing `selectionchange` single-line echo extends to the **full line-range** of the live selection, lighting every counterpart row (`.xlate-echo`) in both directions — the cursor effectively selects both languages simultaneously. CSS block `.bilingual-interleaved`.

**Similarity UX (MeaningPanel):** each similar-hit gains (a) **clause focus** — `bestClause(text, query)` (`src/core/vector/clause.ts`) splits on `.:;·` boundaries (min 25 chars/clause), embeds clauses via the existing `embedText`, cosine-argmax; the winning clause renders emphasized with the remainder collapsed behind "more" — hits become quotable at semantic-clause granularity; (b) **`SimilarityGlyph`** (`src/ui/SimilarityGlyph.tsx`) — an icon-sized radial SVG: query at center, this hit's dot at radius ∝ (1−score), siblings ghosted, so relative relatedness is visible at a glance; the raw score demotes to a tooltip; (c) **imagery grouping** — `IMAGERY_CONCEPTS` (~15 imagery/metaphor/typology concepts with seed phrases: Light & Darkness, Shepherd & Flock, Vine & Vineyard, Water & Baptism, Bread from Heaven, Lamb & Sacrifice, King & Kingdom, Bridegroom & Bride, Desert & Exile, Mountain of God, Temple & Dwelling, Harvest & Vintage, The Way, Rock & Foundation, Fire & Spirit) merged into `concepts.ts` and ingested exactly like the existing taxonomy, so `INSTANCE_OF` grouping spans OT/Psalms/NT through the verse nodes; (d) **lossless nucleus ordering** — every `groupedSimilarToText` UI consumer moves to `nucleatedSimilarToText`: context-matching nucleus groups and atomic representatives first, the complete non-representative remainder under **Further associations**. Every card retains query score, nucleus affinity, source/authority chip, and why-bridge; nuclei are automatic, and manual theme tags are optional curation only.

**Scripture Atlas (BibleView navigation modes):** `AtlasMode = 'canonical' | 'imagery' | 'parallels'` — meaning-first navigation is additive; canonical grids remain. *Imagery mode:* imagery concepts as a differential-size label field (font-size ∝ √(linked verse count); liturgical prominence via CITES counts) grouped under hand-authored `SCENARIO_CLUSTERS` (Creation & Fall, Exodus & Desert, Kingdom & Exile, Wisdom & Psalter, Incarnation, Public Ministry, Passion, Resurrection & Church); tapping a label lists its verse ranges grouped OT/Psalms/NT. *Parallels mode:* `PERICOPES` (`src/core/ontology/parallels.ts`, curated ~60-pericope spine × Mt/Mc/Lc/Jo columns, cross-checked against the vendored Catena Aurea) as aligned rows, font weight ∝ CITES count, click-through `#/verse/…`; chapter-level embedding cosine supplies "complementarities" between untabled stretches.

**Interpretive layer (generalizes the §7.6 Haydock row):** any cleared source vendored under `VENDORED/<source>/` (clone-at-home; `PROVENANCE.md` + `NucleusSourceManifest` lock **before** assimilation — INC-15; additive, nothing deleted) ingests into the existing graph tables with source/authority metadata, embeddings, and FTS. Verse commentary uses `kind='commentary'`, key `commentary:<source>/<Book>/<ch>/<verse>`, and `COMMENTS_ON`; catechetical, magisterial, patristic, scholastic, spiritual, and encyclopedic atomic units keep source-native keys and connect by explicit `CITES`/`INSTANCE_OF` evidence rather than fabricated verse alignment. Query surfaces: `CorpusDb.commentaryFor(book, ch, verse?)` for direct attribution, `CorpusDb.interpretiveNucleiForText(text, opts?)` for atomic multi-source nuclei, and `CorpusDb.nucleatedSimilarToText(text, opts?)` for the complete ordered similarity set. This wave's active nucleus provider is Haydock: whole records coarse-rank by committed embeddings, `bestClause` reranks the shortlist, and verse/concept evidence attaches without re-ingest or manual tags. **This wave ships Haydock 1883** (fulfils the §7.6 row) **and Catena Aurea** (Newman tr. 1841–45); the remaining sources in `DOCS/ScripturalReferences-PublicDomain.md`, plus decision 21's catechetical/magisterial roster, are roadmap modules over the same source-manifest and nucleus contracts. BibleView renders direct commentary read-only; MeaningPanel and ConnectionsPanel consume the lossless nucleated result set.

**Journal sidecar workspace (UI elaboration of §7.6 B-C/B-D per the prototype + PRD):** reader context menus (ReaderView, BibleView, OfficeView once SectionReader lands) gain **"✎ Add to Journal/Homily notes"** and **"🖍 Highlight both panes"**. Capture opens `JournalSidecar` (`src/ui/JournalSidecar.tsx`, right split pane on the MeaningPanel pattern): source block (bilingual quote via `alignSelection` + anchor nodeKey/verse ref + capture timestamp), embedded `AccompanimentEditor`, `ConnectionsPanel` (corpus vector hits via `nucleatedSimilarToText` over note+quote, the user's own past accompaniments via runtime `embedText` against `sidecar_embeddings`, and direct commentary blocks; every card carries a why-bridge line + evidence chips + add-as-source/dismiss — routes, not bare similarity scores), a destinations row mapping to `exposure` + `OccurrenceSelector` (keep as journal | promote to homily seed | attach to theme/series | schedule for a liturgical occasion), and toast feedback. Dual-pane highlight = lightweight accompaniment (quote + quoteAlt) rendered through the existing `mark.ann` pipeline in **both** panes. Priest/laity vocabulary from settings `mode`. Voice dictation and attachments: schema-ready (`attachments` JSON per PRD), out of scope this wave.

## 7.8 Companion engine plane — target contract and current implementation (2026-09-18)

**Reading rule.** The organization-wide guide remains the design direction.
The implementation columns and §7.8.7 are the current source snapshot. A target
ABI method, provider, storage policy or qualification described by the guide
must not be reported as implemented merely because it is specified here.

**Authority and supersession (operator, 2026-09-17).** This section re-baselines the Companion runner layer 1:1 from `DOCS/CHATBOT_SPECS/Edge_Mobile_Web_LLM_Runners_and_Tauri_2_Strategy_Natally_2026-09-17.md` (the standard organization-wide chatbot guide; its §1–11 research is dated 2026-09-13 and its §12–22 Natally continuation supplies the shared-storage/runner-decision patterns — both govern direction, neither replaces this product contract). It **supersedes the 2026-09-16 engine roster inside the §7.6 Companion paragraph** ("TurboQuant on every viable execution platform", WebGPU-WGSL-first, CP.3-era engine order) and the §9.4 `InferenceBackend` row's provider list; everything else in §7.6 (ChatView presentation, CompanionMemory, entitlements, one-object sidecar) stands unchanged. Operator directive recorded with this re-baseline: **the Companion ships no preview/mock/placeholder engine surface to users** — the mock `MockEngine` remains a test fixture behind the same interface only; every user-facing engine surface is a real provider or an honest "unsupported/needs setup" state.

### 7.8.1 Layer contract (guide §5 — the module is the contract)

| Layer | Shared contract | SanctissiMissa realization |
|---|---|---|
| Experience | ChatView badge/panel (§7.6, CP.5 — landed), transcripts, citations, model picker surface | existing `src/ui/ChatView.tsx` + `ModelPicker` (§7.8.5) |
| Orchestration | messages, retrieval, prompt policy, cancellation — no runner-specific imports | `ChatController` currently probes/initializes providers, keeps in-memory turn history and streams generation; optional system context carries orientation. Retrieval is not wired into this path. |
| Capability broker | probe memory, acceleration, context ceiling, model formats, tool constraints | `capability-broker.ts`; native build/CPU report and browser adapter/memory heuristics. No smoke generation or measured memory qualification occurs during the probe. |
| Runner ABI | target `load, warmup, generate-stream, embed, tokenize, cancel, unload, health, estimateMemory` | Implemented `IInferenceEngine` is `probe/init/generate/batchScore/kvStats/reset/close`; extended methods remain targets. Native cancellation/tokenization also have IPC commands. |
| Model manager | signed manifest, resumable chunks, hashes, variants, storage policy, license acceptance | `DesktopModelLibrary`, `WebModelLibrary`, `DownloadManager` implement lookup/write/verification/locking. Signed manifests, resume, leases and license acceptance are not implemented. |
| Knowledge services | corpus retrieval, embeddings, graph memory, citations, context packing | Corpus graph/vector queries and sidecar lore storage exist outside the current chat path. No `CompanionMemory` implementation or retrieval/citation injection in `ChatController`. |
| Control plane | entitlements, model catalog, optional hosted fallback | Vendored native catalog and executable WebLLM manifest are connected. RevenueCat gates and hosted inference remain target integrations. |

### 7.8.2 Runner provider roster and phases (guide §4, §10)

The correction this roster embodies: **stop treating a particular fork, model family, or browser package as the module.** TurboQuant is a KV-cache-compression capability negotiated per runner — compressing the growing cache, never the weights — and is developed as Phase 2, not Phase 1.

| Provider | Current executable surface | Target role / phase |
|---|---|---|
| **Native llama.cpp** | `NativeRunnerProvider` → official Tauri invoke/Channel → `src-tauri/src/inference.rs`, using `llama-cpp-2` 0.1.156. Enabled only with `native-inference`, 64-bit, non-Windows. Model object persists; generation creates its context per call and uses greedy sampling. | Phase 1 installed-build baseline. Windows and 32-bit Android are compiled as unsupported stubs, even on a Windows-native host under the current cfg. No atomic-TurboQuant fork or GPU backend selection is wired here. |
| **WebLLM** | `WebLlmRunnerProvider` calls `CreateMLCEngine` in the page, using the installed package's compiled-model manifest and cache. | Phase 1 browser baseline. Worker hosting and self-hosted model/runtime assets remain targets; the current code does not construct a worker. |
| **CPU/WASM fallback (`turboquant-wasm`)** | Dependency/vendored material only; no connected fallback provider. | Phase 1 target, currently unimplemented. A browser without WebGPU cannot generate through the current app. |
| TurboQuant KV compression | wherever fused kernels are validated (native first) | Phase 2 context advantage; capability flag, not a UX mode |
| Bonsai 27B 1-bit/ternary | qualified flagships/laptops only | Phase 3 optional high-density tier; promotion only where it beats baseline end-to-end (guide §9 matrix) |
| LiteRT-LM | cross-platform CPU/GPU/NPU challenger | Phase 4 strategic second engine, qualification-gated |
| llama.cpp WebGPU (LlamaWeb) | browsers | Phase 5 consolidation candidate — the superseded 2026-09-16 "WebGPU TurboQuant WGSL engine extraction" idea lives on here, as a *later* phase, not the near-term deliverable |
| `HostedEngine` (metered proxy) | entitlement `companion_hosted` | later tier, unchanged from §7.6 |

**Qualification target:** a provider must pass smoke generation and device memory,
latency and cancellation checks before being called qualified. Current probes do
not perform this acceptance. The native probe reports a fixed 3 GiB budget and
8,192-token ceiling; these are configured ceilings, not Z Fold measurements.

### 7.8.3 Model tiers and acceptance (guide §7, §8)

| Tier | Target | Strategy |
|---|---|---|
| Native preferred default | Compatible installed runtime | **Qwen 3.5 2B**, from `config/companion-defaults.json`, takes precedence when the catalog/budget filter accepts it. LFM is excluded from automatic fallback selection. This is configured preference, not device qualification. |
| Browser default | WebGPU browser | First budget-compatible executable entry from WebLLM's size-ordered manifest. It is not represented as Qwen 3.5 2B unless that exact executable entry exists. |
| Quality | 12–16 GB devices | **4B–9B** specialist — beats a generic 27B for this UX (guide §7 SanctissiMissa row) |
| High-density experimental | qualified flagships | Bonsai 27B 1-bit — conditional on Phase-3 qualification |

**Acceptance for any model/engine promotion is retrieval quality and citation fidelity on the liturgical corpus** (feast/propers questions answered from the corpus with correct deep links), plus cold-load, first-token latency, sustained decode, peak memory with UI + index active, and cancellation — not parameter count or generic benchmarks (guide §9 harness, adapted).

### 7.8.4 Model manager — retained target contract (partially implemented)

Decision 22's content-addressed layout (`models/sha256/<digest>/…` under the
resolved storage root) is implemented. The following completion requirements
remain the target contract; §7.8.7 records what exists and its limits:

- **Build-config parity:** one generated artifact (`scripts/generate-storage-config.mjs` → `config/asset-storage.generated.json`: `{schema, scope}`) consumed by BOTH Vite and Rust (`src-tauri/src/storage_config.rs`, `include_str!` + `cargo:rerun-if-changed`); generated under the release lock; build fails on generation/parity failure. `src/core/storage/root.ts` remains the frontend resolver, now reading the generated config.
- **Content identity:** SHA-256 + exact byte count; immutable object paths; a small transactional **catalogue/alias index** maps logical model IDs/revisions → digests (multiple aliases may resolve to the same bytes); runtime qualification (backend, context limit, chat template, hardware evidence) is recorded separately from file presence.
- **Resolve-existing-first:** lookup checks the shared library, then authorized legacy/private caches, before any network acquisition; missing-permission is a distinct result from missing-bytes; after a denied/expired grant the UI offers "Use existing library"/"Allow access", never a silent second multi-GB download.
- **Concurrency:** digest-keyed **cross-process lock** (OS file lock on desktop — a JS mutex cannot serialize unrelated native processes), re-lookup inside the lock, single writer, resumable HTTP-Range downloads with ETag/revision validation, hash of the persisted **full** content before commit, atomic verified publication with `.complete` marker; interrupted/corrupt artifacts never resolve.
- **Typed access locators + leases:** native path / descriptor+offset / document URI / browser handle — never a forced path string from web content; readers hold leases for the engine's lifetime; app removal releases claims, never shared bytes.
- **Platform roots (guide §14):** Linux AppImage/deb `~/.local/share/<scope>` (XDG); Windows Profile-root shared library (MSI + MSIX editions converge outside virtualized AppData — see guide §19.3, applies when the Windows native host lands); browser/PWA OPFS/Cache Storage under the origin with persistence requested and quota checked; **Android (resolves the decision-22 open question):** SAF user-selected library (persistable URI grant per app) + optional installed library-provider app owning catalogue/download transactions + `BlobStoreManager` for immutable blobs with exact shared `BlobHandle` identity; a content URI is opened via `ContentResolver` with seekability qualified — never converted to a filesystem path; materializing an unseekable provider is recorded as a second disk copy, honestly.

### 7.8.5 Model registry and the model picker (operator directive 2026-09-17)

The native catalog comes from the vendored Atomic Chat catalogue/recommendations
under `reusable-chatbot/model-registry/data/`, with provenance recorded alongside
them. `buildCompanionCatalog` adds the explicitly configured Qwen 3.5 2B preference,
ranks/deduplicates entries, and filters by the capability report. Browser choices
come from WebLLM's actual `prebuiltAppConfig.model_list`, not native GGUF files.
Selection persists in localStorage, separately from sidecar settings. Ranking and
budget estimates do not prove architecture support, download size or successful
inference on a particular phone.

The model picker and ChatView show the selected/recommended name, approximate
size, “Companion choices” and “Prepare Companion”. Preparation starts explicitly;
an already verified selected native model is initialized automatically. Settings
and chat share one provider. Downloading/verifying/file-present and engine-ready
are distinct states. No resume, usage accounting or claim/delete control is exposed
by the current picker. Browser “About … MB” currently derives from manifest VRAM
requirements, not an exact transfer size. Errors use authored guidance; raw
details go to Diagnostics. The old mock remains an unconnected test helper.

### 7.8.6 Current entity table (source snapshot)

| Entity | Contract |
|---|---|
| `CapabilityReport` (`reusable-chatbot/core/capability-broker.ts`) | `{ runtime: 'tauri'\|'web'\|'android', memoryBudgetBytes, accelerations: string[], contextCeiling, weightFormats, kvFormats, threads, notes }` — probed per platform (Rust probe native; JS probe web), cached per session, re-probed on demand |
| `NativeRunnerProvider` / `WebLlmRunnerProvider` | `reusable-chatbot/engines/native/index.ts` / `engines/webllm/index.ts`; native commands in `src-tauri/src/inference.rs`. Two connected providers; no `WasmRunnerProvider` implementation. |
| `AssetStorageConfig` | generated `config/asset-storage.generated.json` `{schema, scope}`; one artifact feeds Vite + Rust; fails closed |
| `ModelLibrary` / `DesktopModelLibrary` / `WebModelLibrary` | Interface in `src/core/model-store/types.ts`; classes in `store.ts`. `lock`, `lookup`, `beginWrite`, `remove`, `onProgress`; writes expose `write/finish/abort`. No `library.ts`, lease or `release` API exists. |
| `ModelCatalogEntry` / `RankedModel` / `buildCompanionCatalog` | Types/ranking in `reusable-chatbot/model-registry/`; host integration in `src/core/chat/models.ts`. Native preference is explicit config; browser uses its own executable manifest. |
| `CompanionModelsProvider` / `ModelPicker` | `src/ui/ModelPicker.tsx`; one app-global selection/download owner; localStorage `chat.modelId` and `sam.model.alias.assets` (URL → verified `{sha256, bytes, fileName}`). |
| `DownloadManager` | `src/core/model-store/download-manager.ts`; `acquire` returns `{asset, promise, abort}`. Progress phases: `looking-up`, `downloading`, `verifying`, `ready`, `needs-grant`, `failed`; retries restart transfer. |
| `ChatController` / `ChatView` | Controller in `reusable-chatbot/core/chat-controller.ts`; UI in `src/ui/ChatView.tsx`. Engine init precedes send; technical exceptions are logged, never yielded as assistant tokens. History is in-memory and clears when engine closes. |
| `DiagnosticStore` / `installDiagnosticCapture` / `DiagnosticsWindow` | `src/core/diagnostics/store.ts`, `capture.ts`, `src/ui/DiagnosticsWindow.tsx`. Capture starts before React; viewer is mounted outside `App` under the shared model provider. |
| `GUIDE_STEPS` / `OrientationGuide` | `src/core/orientation/guide.ts`, `src/ui/OrientationGuide.tsx`. Six registered targets; saved `{completed, step}` under localStorage `sanctissimissa.orientation.v1`; no arbitrary model-provided selector or JavaScript execution. |
| `HostedOpenRouterProvider` | `reusable-chatbot/engines/hosted-openrouter/index.ts` — OpenAI-compatible SSE streaming provider over `https://openrouter.ai/api/v1`; **automatic debug default engine on every platform** (amendment §E, pending signoff): tried first by ChatView, local providers retained and picker-selectable; key by pointer (`VITE_OPENROUTER_API_KEY`), `debugEvent('hosted-openrouter', …)` diagnostics, never the key |
| `resolveHostedEngine` / `hostedProvider` config | `src/core/chat/resolve.ts` + `config/companion-defaults.json` — `(key, onProgress?) => Promise<Resolution>`; config block `{ kind: 'openrouter', baseUrl, model: 'openrouter/free', fallbackModel: null, modelLabel: 'OpenRouter Free' }`; feedback `hostedKeyMissing` / `hostedNetwork` / `hostedLimited` in `src/core/chat/feedback.ts` |
| `occupiedRects` / `resolveGuidePlacement` / `ORIENTATION_GAP` | `src/core/orientation/layout.ts` — workspace-aware placement for both orientation cards (amendment §D, pending signoff): live `.chat-panel`/`.rail`/`.masthead` rects; saved-position validity check; top-right → bottom-right → top-left → bottom-left anchor scan 16 px in / 64 px header zone; `'compact'` fallback presentation |
| `RunnerPhases` | Phase 0 contract freeze → 1 dependable baseline (CP.2→CP.4, CP.7, CP.9) → 2 TurboQuant KV → 3 Bonsai → 4 LiteRT-LM → 5 llama.cpp-WebGPU consolidation (guide §10; Phases 2–5 expand to self-contained tasks when reached) |

The historical Stanza CP derivation remains recorded in `CHECKLIST.md`. This
source reconciliation does not mark its acceptance items complete or re-derive
tasks without the amendment signoff required by `CLAUDE.md`.

### 7.8.7 Implemented lifecycle and evidence boundaries

`main.tsx` installs diagnostic capture, then renders `CompanionModelsProvider`
around `App` and `DiagnosticsWindow`. `App` owns the workspaces, ChatView and
orientation. The official Tauri API is chosen using `__TAURI_INTERNALS__`;
there is no dependency on a non-existent `window.invoke` function.

Model preparation follows this sequence:

1. Probe the runtime; load its actual catalogue. Restore a supported explicit
   `chat.modelId` or select the configured native preference/browser candidate.
2. Native installed identities are looked up in the content-addressed store.
   File states are `idle/downloading/verifying/downloaded/failed/unsupported`.
   Catalogue checking/error are separate picker state. Browser `downloaded`
   currently means preparation was requested: WebLLM performs acquisition at init.
3. “Prepare” starts acquisition for the selected entry. Native byte streaming
   records a stable operation identity, accepts exact source length for estimated
   catalogue sizes, writes 4 MiB chunks, verifies/publishes the returned digest
   and byte count, and remembers that identity. There is a 60-second transfer
   stall deadline. The downloader requests `Range: bytes=0-`; it does **not**
   resume partial data or validate ETag/revision continuity. Cancellation removes
   staging through the now-registered `model_remove_staging` command.
4. File readiness triggers provider resolution and `ChatController.useEngine`.
   Native loading runs via `spawn_blocking`; its Channel reports `file.check`,
   `backend.init`, `model.load`, `session.create`, `session.ready`, plus actual
   llama.cpp progress fractions. WebLLM forwards its original init reports and
   checks membership in `prebuiltAppConfig.model_list`; the nonexistent
   `hasModelInModelList` API is no longer called.
5. ChatView owns `idle/starting/ready/failed`. Only successful init enables
   sending. Slow startup is acknowledged at 30 seconds; two minutes without
   numeric progress triggers recovery. Stale completion cannot set a newer
   selection ready. Cancel currently cancels UI adoption of pending init and
   closes it after it settles; it does not interrupt llama.cpp model loading.
6. Generation uses real provider tokens, separate authored recovery notices,
   and editable retained drafts. Orientation supplies actual registered visible
   controls as system context. No corpus retrieval, deep-link citation checking,
   persistent transcript or lore distillation is connected to this generation path.

**Storage limits:** native scope is an app-data sibling on desktop and app-private
on mobile. The Rust store uses exclusive-create lock files with a TTL, not a
kernel-held lock/lease protocol. Unknown-digest downloads use a URL-derived lock
key. Native lookup reads/hashes the file, but only compares the hash for files
at most 64 MiB; large-file integrity is currently trusted from commit metadata.
That is not continuous large-file corruption detection. Native and OPFS libraries
exist, but WebLLM's compiled assets use WebLLM's own cache. Android SAF/provider/
BlobStore grants and Windows shared Profile-root storage are not implemented.

**Diagnostics limits:** 4,000 in-memory events retain receipt sequence, ISO time,
elapsed time, source, level, operation and correlation ID. Errors include stack
and cause. Typed binary views are summarized by byte length; plain arrays over
256 entries by length. Fetch capture observes request and response headers, not
full body completion; native load callbacks and the model downloader add their
own events. No stdout/stderr adapter, file-backed log, automatic upload or
diagnostic interpretation is present. Pop-out depends on `window.open` support;
the floating viewer remains the fallback.

**Orientation limits:** completion is written only by Finish after the last step;
Later is session-local. Generated explanations are optional and wait for real
engine readiness. The Companion can append `[[guide:<id>]]` to highlight a
registered visible target; “Show me” calls that element's click handler. The
Companion target is currently the panel element, not a separate actionable
control; highlighting it works but clicking it does not perform setup. Automatic
chatbot narration and final phone layout/interaction qualification remain pending.

**Verification at this source revision:** `npx tsc -b --pretty false` passed;
61 focused Node tests passed across browser/native provider interfaces, model
store transfer integrity, picker/ChatView wiring, navigation, diagnostics and
orientation state. Corpus-dependent suite execution is blocked by the absent
`assets/missal.db`. No Rust toolchain/device/browser acceptance run establishes
that this revision loads Qwen or generates a reply on the Z Fold. CodeGraph
0.9.4 indexed 187 files / 2,710 nodes / 6,070 edges. `codegraph sync` then
reported “Already up to date”, and `codegraph status` confirmed that state.
This verifies source structure, not runtime behavior. Its local database is
ignored by Git and does not update `asrock`.

## 8. Entity Table

Historical status: **S** = recorded as implemented at the row's original checkpoint;
**P-<phase>** = planned target location. These inherited phase labels do not mean
the present checkout was release-tested. The current snapshot at the top and
§7.8 take precedence where implementations or names have changed. Corpus assets
must be provisioned separately; an `S` corpus row does not mean this checkout
contains its bytes.

### Corpus pipeline (build time)

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| `ingest-corpus` | Node script | `scripts/ingest-corpus.mjs:1` | S | VENDORED flat-text → `assets/missal.db`; regenerates fill log | `node --experimental-strip-types scripts/ingest-corpus.mjs [outDb]` |
| `parseDOFile` | function | `scripts/do-parse.mjs` | S | DO `.txt` → ordered `[Section]` map (qualifier → `meta.qualifier`) | exported by `do-parse.mjs` |
| `parseRank` / `ruleVide` | functions | `scripts/do-parse.mjs` | S | `[Rank]` `name;;class;;num` parse; `vide C-ref` extraction | — |
| `CorpusTree` / `loadPrayers` / `resolveContent` | class/fns | `scripts/do-parse.mjs` | S | vendored-tree file access; `&`/`$` prayer expansion; `@include` + xform resolution | — |
| `FillLog` / `firstCitation` | class/fn | `scripts/do-parse.mjs` | S | fill audit rows → `DOCS/CORPUS-FILL-LOG.md`; `!Ps 27:8-9` citation parse | — |
| `Scripture` | class | `scripts/scripture.mjs` | S | citation → verse text from vendored Vulgate (la) / Douay-Rheims (en) | — |
| `sync-db` | Node script | `scripts/sync-db.mjs:1` | S | `assets/missal.db` → `public/missal.db` (pre-dev/pre-build) | — |
| `legacy-file-meta.json` | data | `scripts/legacy-file-meta.json` | S | rank/color per file key salvaged from legacy HelloWord db, consumed by ingest | `{ "<path>": {color, rankClass, rankNum, title} }` |
| `missal.db` | SQLite | `assets/missal.db` | S | canonical read-only corpus (nodes/edges/text_blocks/embeddings/search) | schema §7 |
| `embedText` / `EMBED_DIM` / `cosine` | fn/const/fn | `src/core/vector/embed.ts:1` | S | 128-d hashed-trigram int8 embedding; cosine over Int8Array | `embedText(text): Int8Array`, `EMBED_DIM = 128` |

### Core model + calendar (runtime)

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| `computus` | module | `src/core/calendar/computus.ts:1` | S | Butcher's Easter, DO week keys, season/color (feast-title fallback knows martyr/blood/cross/apostle→red, cathedra/Marian/angel→white), UTC-safe | `getEaster(year)`, `parseISODate(iso)`, `getWeekKey(date)`, `getSeason(weekKey)`, `seasonColor(weekKey, feast?)`, `dateForWeekKey(weekKey, nearISO)` |
| `resolveWinner` / `DayFileMeta` | fn/type | `src/core/calendar/precedence.ts:1` | S | 1962 precedence incl. privileged Lenten ferias | `resolveWinner(dow, season, tempora, sancti[])` |
| `Station` | interface | `src/core/model/massOrdo.ts:1` | S | subway station | `{ id, latin, english, kind: 'ordinary'\|'proper'\|'conditional'\|'switch', line, sectionKey?, branch?, activeIn?, note? }` |
| `MASS_ORDO` / `trunkOf` / `branchOf` / `stationActive` | const/fns | `src/core/model/massOrdo.ts:55` | S | all stations; line/branch selectors; seasonal activity | — |
| `stripStations` / `stationForAnchor` | fns | `src/core/model/massOrdo.ts:171` | S | map-strip station sequence (skeleton trunks + season's chant switches after the Epistle); inverse reader-anchor → station id for scroll-spy | `stripStations(season): Station[]`, `stationForAnchor(anchor): string \| null` |
| `StationInfo` / `PlannedMedia` / `STATION_INFO` / `HOUR_INFO` | types/consts | `src/core/model/stationLore.ts:1` | S | one-breath "what this is" + planned media asset per station / hour, feeding `MapFlyout`; inventory `DOCS/MEDIA-PLAN.md` (39 assets); C1's four-field `STATION_LORE` will join this file | `StationInfo { about, media: PlannedMedia { id, kind: 'video'\|'photo', caption } }` |
| `MASS_SECTION_ORDER` | const | `src/core/model/massOrdo.ts:39` | S | canonical proper-section order | `readonly string[]` |
| `ORDO_STATION_SECTION` | const | `src/core/model/massOrdo.ts:99` | S | ordinary station id → `Ordo/Missae` section | `Record<string, string>` |
| `READER_ORDER` | const | `src/core/model/massOrdo.ts:121` | S | Ordinary ⋈ propers interleave for the full-Mass reader | `{ kind: 'ordo'\|'proper'; section: string; title?: string }[]` |
| `Hour` / `OFFICE_CURSUS` | interface/const | `src/core/model/officeCursus.ts:8` | S | eight hours, rubrical skeleton | `Hour { id, latin, english, clock, parts[] }`; ids `matutinum, laudes, prima, tertia, sexta, nona, vesperae, completorium` |
| `Lore` | interface | `src/core/model/stationLore.ts:1` | P-C | one lore record | `{ what: string; origins: string; evolution: string; novusOrdo: string }` |
| `STATION_LORE` | const | `src/core/model/stationLore.ts` | P-C | lore per `Station.id` — **every** id in `MASS_ORDO` | `Record<string, Lore>` |
| `LINE_LORE` | const | `src/core/model/stationLore.ts` | P-C | lore per track/route element | `Record<LineLoreId, Lore>`; `type LineLoreId = 'line-catechumens'\|'line-faithful'\|'connector'\|'ember-loop'\|'chant-graduale'\|'chant-alleluia'\|'chant-tractus'\|'chant-graduale-p'\|'super-populum-spur'` |

### Data layer (runtime)

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| `GraphNode` / `SectionText` / `SimilarHit` / `ConcordanceHit` / `CrossRef` / `DayInfo` | types | `src/core/data/types.ts:1` | S | shared data shapes | `SectionText { nodeKey, section, latin, english, sourcePath, fromCommune }` |
| `ReaderEntry` | interface | `src/core/data/types.ts` | P-B | renderable reader row (moves out of ReaderView.tsx) | `extends SectionText { ordinary: boolean; displayTitle: string; anchor: string }` |
| `CorpusDb` | class | `src/core/data/corpusDb.ts:34` | S | single sql.js query layer (web = native) | `static open(bytes)`, `getFileNode`, `getSanctiForDate`, `asDayMeta`, `communeOf`, `getMassTexts(path)`, `getOrdoTexts()`, `crossRefs`, `similarToText`, `concordance` |
| `CorpusDb.getFileSections` / `CorpusDb.hasFile` | methods | `src/core/data/corpusDb.ts` | P-B | public ordered section access (meta sections excluded) / file existence | `getFileSections(path: string): SectionText[]`, `hasFile(path: string): boolean` |
| `loadCorpusBytes` / `isTauri` | fns | `src/core/data/loadCorpus.ts:13` | S | the only platform-divergent data code | web `fetch('/missal.db')`; Tauri `invoke('load_corpus')` |
| `appNamespace` / `configuredScope` / `storageRootName` / `orgNamespace` | fns | `src/core/storage/root.ts:1` | S | org namespace + storage-scope resolution (decision 22): `.env` toggle common (`mba.robin`, org-shared LLM/corpus caches) vs app (`<namespace>`); desktop passes the root to the sidecar commands as `scopeDir` | `appNamespace(): string`, `configuredScope(): 'common' \| 'app'`, `storageRootName(): string`, `orgNamespace(app?): string` |
| `resolveDay` | fn | `src/core/data/liturgicalDay.ts:15` | S | date → `DayInfo`, memoized | `resolveDay(db, iso)` |
| `massTextsForDay` | fn | `src/core/data/liturgicalDay.ts:56` | S | day's Mass propers with ferial delegation ("de Dominica praecedenti" when the feria file has no Mass sections); rows keep real sourcePath | `massTextsForDay(db, day): { texts: SectionText[]; sourcePath: string }` |
| `Incipit` / `firstWords` / `stationIncipits` | type/fns | `src/core/data/stationIncipits.ts:1` | S | first words of the day's actual texts per station, dual-language (Latin normative, English nullable) — the live layer of the flyouts | `stationIncipits(db, day): Map<string, Incipit { la, en }>` |
| `OfficeSlot` / `HOUR_SECTION_PATTERNS` | type/const | `src/core/data/officeTexts.ts` | P-B | per-hour ordered regex slot plans over ingested DO section names | `OfficeSlot { pattern: RegExp; title?: string }`; `Record<string, OfficeSlot[]>` keyed by the eight `Hour.id`s |
| `getOfficeTexts` | fn | `src/core/data/officeTexts.ts:1` | P-B | assemble one hour's bilingual texts for a day (own sections first, commune fallback, dedup by anchor) | `getOfficeTexts(db: CorpusDb, day: DayInfo, hourId: string): ReaderEntry[]` |
| `OFFICE_SCHEMA_SQL` | const | `scripts/ingest-office.mjs:26` | S | office-plane DDL applied into `missal.db` at ingest (office_psalm_schema, office_nocturn_versicle, office_skeleton, kalendar, kalendar_transfer). *Deviation from the §7.5 draft:* skeletons ingest from `horas/Ordinarium/<Hour>.txt` (DO's actual hour scripts) rather than the Special files, and the §7.5 `office_seasonal` set (invitatories, Marian antiphons, doxologies, benedictions) is served by the ordinary section tables (`Psalterium/Special/*`, `Psalterium/Mariaant`, …) — no separate table | string |
| `ingestOfficePlane` | fn | `scripts/ingest-office.mjs` | S | ingest v3 stage: Psalmi {major,matutinum,minor} → psalm schema (La+En merged), Ordinarium skeletons, Kalendaria chain (1570→1960) + Transfer tables. `role_rubrics` (OA.4) and the full S/A/C route sweep (OA.5) remain open | invoked from `ingest-corpus.mjs` |
| `OfficeEngine` / `buildHour` / `OfficeOpts` | class/fn/type | `src/core/office/engine.ts` | S | §7.5 runtime hour construction: skeleton walk → conditional eval (full day context) → macro/psalm expansion → psalmody with feast-antiphon override → lessons/responsories/Te Deum → capitulum-hymn-versicle chains → canticles → oratio + commemorations → seasonal Marian antiphon | `buildHour(db, day, hourId, opts): OfficeEntry[]`; `OfficeOpts { rubricSet: '1960' }` (massForm/roleLens land with `role_rubrics`) |
| `vero` / `processConditionalLines` / `applyConditionals` | fns | `src/core/liturgy/conditionals.ts` | S | faithful port of DO SetupString conditional semantics (stopwords/scopes/subjects); two-phase: ingest resolves version facts, runtime the rest. Supersedes the drafted `evalCondition` | `vero(cond, ctx): boolean\|null`, `applyConditionals(text, ctx): string` |
| `resolveDirectiveRuntime` | fn | `src/core/office/resolve.ts:1` | P-O | runtime `@`/`&`/`$` resolver against the graph (same contract as ingest resolver) + S/A/C supplied-text lookup | `(db, directive, ctx) => SectionText \| null` |
| `MassForm` / `RoleLens` | types | `src/core/office/types.ts:1` | P-O | `'lecta'\|'cantata'\|'sollemnis'`; `'celebrant'\|'diaconus'\|'subdiaconus'\|'ministri'\|'laity'\|'none'` | — |
| `TrayPanel` | comp | `src/ui/TrayPanel.tsx:1` | P-O | slide-out tray: theme, mode, mass form, role lens, rubrics on/off, typeface, font size — persisted to sidecar settings | props `{ sidecar: SidecarDb \| null }` |
| `--supplied-ink` / `--supplied-bg` | CSS tokens | `src/styles.css` | P-O | supplied-content rendering (lighter ink, tinted bg) in all 12 themes | — |
| `SIDECAR_SCHEMA_SQL` | const | `src/core/data/sidecarDb.ts` | P-D | DDL §7 verbatim | string |
| `SidecarDb` | class | `src/core/data/sidecarDb.ts:1` | P-D | user-data plane (sql.js; IndexedDB blob on web, file via Tauri cmds) | `static open(): Promise<SidecarDb>`, `persist()`, `listAnnotations(nodeKey?)`, `addAnnotation(a)`, `removeAnnotation(id)`, `listHomilies(liturgicalKey?, year?)`, `upsertHomily(h)`, `listJournalEntries(liturgicalKey?)`, `upsertJournalEntry(e)`, `listThemeSpans()`, `upsertThemeSpan(t)`, `deleteRow(table, id)` (tombstone), `getSetting(key)`, `setSetting(key, value)` |
| `migrateLocalStorageAnnotations` | fn | `src/core/data/sidecarDb.ts` | P-D | one-shot import of v0.1 localStorage annotations | `(sdb: SidecarDb) => number` (rows migrated; idempotent via settings flag `migrated.localStorage`) |
| `Homily` / `JournalEntry` / `ThemeSpan` / `UserMode` | types | `src/core/data/types.ts` | P-D | sidecar row shapes (camelCase mirrors of §7 columns) | `UserMode = 'priest' \| 'laity'` |
| `annotations store (legacy)` | module | `src/core/annotations/store.ts:1` | S | v0.1 localStorage store — kept until D-migration, then delegates to SidecarDb | `Annotation { id, nodeKey, quote, note, color, createdAt }`, `addAnnotation`, `removeAnnotation`, `annotationsFor` |

### Feature modules

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| `ThemeFamily` / `ThemeMode` | types | `src/core/theme/themes.ts:1` | P-E | `'slate'\|'minimal'\|'skeuomorphic'\|'retro-futurist'\|'brutalist'\|'retro-terminal'\|'sanctissimissa'\|'hello-word-glow'` (§7.7, DOCS/THEMES.md); `'light'\|'dark'`; `LEGACY_FAMILY_ALIASES`/`normalizeFamily` migrate renamed ids | — |
| `THEME_FAMILIES` / `DEFAULT_FAMILY` | consts | `src/core/theme/themes.ts` | P-E | picker metadata; default `'skeuomorphic'` | `{ id: ThemeFamily; label: string }[]` |
| `applyTheme` / `systemMode` | fns | `src/core/theme/themes.ts` | P-E / GL.1 | sets `data-theme` + `data-mode` + independent `data-glass` on `<html>`; `prefers-color-scheme` probe | `applyTheme(family: ThemeFamily, mode: ThemeMode, glass?: boolean): void`, `systemMode(): ThemeMode` |
| `ThemeModePreference` / `ThemePreference` / `ThemeSettingsStore` / `normalizeThemePreference` / `readThemePreference` / `writeThemePreference` | types/fns | `src/core/theme/themes.ts:17` | GL.1 | Validated appearance preferences, legacy migration, shared sidecar/local cache persistence | Exact fields/signatures in [optional-glass entity table](ARCHITECTURE/sanctissimissa-v1.39.15371-optional-glass-20260913.md) |
| Optional glass CSS / Glass surface set / Checkbox CSS / App theme restoration | rules/effect | `src/styles.css:953`, `src/App.tsx:85` | GL.1 / GL.2 | Palette-independent frosted surfaces; native labelled checkbox; restore at startup; opaque accessibility/print fallback | [Contract and design](ARCHITECTURE/sanctissimissa-v1.39.15371-optional-glass-20260913.md) |
| `ExportOpts` / `exportHtml` / `exportMarkdown` / `exportJson` / `downloadFile` | type/fns | `src/core/export/exporters.ts:1` | P-F | serialize current day/hour entries ± annotations | `exportHtml(day: DayInfo, entries: ReaderEntry[], opts: ExportOpts): string` (same shape for Md/Json); `ExportOpts { includeAnnotations: boolean; annotations: Annotation[] }`; `downloadFile(name, mime, content)` |
| `SharePayload` / `buildShareUrl` / `parseDeepLink` | type/fns | `src/core/share/shareLink.ts:1` | P-F | deep-linkable share payload | `SharePayload { view: string; date: string; section?: string; quote?: string }`; `parseDeepLink(search: string): SharePayload \| null` |
| `FeatureId` / `FEATURE_GATES` | type/const | `src/core/entitlements/index.ts:1` | P-G | gate map is data; all `null` (ungated) in v0.2 | `FeatureId = 'homily-planner'\|'journal'\|'themes-premium'\|'export'\|'share'\|'office'`; `Record<FeatureId, string \| null>` |
| `initEntitlements` / `hasEntitlement` / `useEntitlement` / `entitlementsReady` / `EntitlementGate` | fns/hook/comp | `src/core/entitlements/index.ts` | P-G | RevenueCat-authoritative check; graceful gate UI | `initEntitlements(apiKey: string \| null): Promise<void>`, `hasEntitlement(f: FeatureId): boolean`, `useEntitlement(f: FeatureId): boolean`, `entitlementsReady(): boolean`, `<EntitlementGate feature fallback?>{children}</EntitlementGate>` |
| `VITE_REVENUECAT_API_KEY` | env var | `.env` (gitignored) | P-G | RC public key; absent ⇒ everything ungated | — |
| `DOCS/ENTITLEMENT-SYNC.md` | spec doc | `DOCS/ENTITLEMENT-SYNC.md` | P-G | BTCPay/WooCommerce → RevenueCat server bridge interface spec | webhook intake, HMAC, idempotent grant — spec only, separate deployable |

### UI surfaces

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| `App` / `View` / `NAV` | comp/type/const | `src/App.tsx:22` | S | shell, rail nav, day chip, `MapStrip` under the masthead, `.split`/`.single` layout, focus routing, source-day search-hit navigation; also owns the **splash** (the `!db` loading branch doubles as it per the app-chrome SOP): rose, title, and a `.splash-meta` line reading `v{versionInfo.version} · © 2026 Robin L. M. Cheung, MBA`. **Motto (operator directive 2026-12-15, pending signoff):** the splash motto string is exactly `AD MAJOREM GLORIAM DEI` — this word order is deliberate, to distinguish the product from the Jesuit motto ("Ad maiorem Dei gloriam"), with which it has no affiliation. It replaces `AD MAIOREM DEI GLORIAM` in both places it is rendered: `src/ui/SplashScreen.tsx` (`.sm-splash-motto`) and the pre-hydration splash in `index.html`. No other splash string changes | `View = 'map'\|'reader'\|'annotations'\|'calendar'\|'office'\|'bible'\|'journal'\|'homily'\|'settings'\|'about'`; state `focus { section, nonce }`, `activeStation: string \| null`, `officeHour: string` |
| `MapStrip` | comp | `src/ui/MapStrip.tsx:1` | S | ever-present compact subway strip (decision 17): Mass line / Office cursus, index-based journey states, container-only auto-centering, hover flyouts | props `{ db, day, view, activeStation, officeHour, onStation, onHour }` |
| `MapFlyout` / `FlyoutData` | comp/type | `src/ui/MapFlyout.tsx:1` | S | hover/focus flyout shared by strip + full map: dual-language incipit, about, flagged planned-media slot | props `FlyoutData { title, subtitle, incipit, about, media, x, y }` |
| `SubwayMap` / `StationDot` | comps | `src/ui/SubwayMap.tsx:28` | S | SVG Mass map; hover flyouts via `data-sid` event delegation (M); P-C adds lore callout triggers | props `{ db, day, onStation }` |
| `LoreCallout` | comp | `src/ui/LoreCallout.tsx:1` | P-C | rich positioned popover, keyboard/touch accessible, scrollable | props `{ title: string; subtitle?: string; lore: Lore; x: number; y: number; onClose: () => void }` |
| `ReaderView` | comp | `src/ui/ReaderView.tsx:53` | ✅ | Mass-proper concerns ONLY: `READER_ORDER` assembly, seasonal chant filter (`stationActive`), Mass-specials filter, focus scrolling, scroll-spy for the map strip, export bar. Rendering and interaction delegate to `SectionReader`; re-exports `SelectionAction` for compatibility. | props `{ db, day, focusSection, focusNonce, onAction, sidecar?, onCapture?, onVisibleSection? }` |
| `SectionReader` / `SelectionAction` / `ReaderSection` / `MenuContext` | comp/types | `src/ui/SectionReader.tsx:1` | ✅ | **THE** bilingual reading surface, mounted by ReaderView, OfficeView and BibleView. Owns column/interleaved rendering, the line echo, the phrase echo (`alignPhrase`), the word flyout (`placeFloatingCallout`/`reconcileCallout`), the selection context menu with ESC + outside-click dismissal, right-click-on-hovered-word (`wordAtPoint`), Copy, dual-language Highlight, and annotations. A view that re-implements any of it is a defect. | props `{ db; sections: ReaderSection[]; sidecar?; onAction?; onCapture?; menuExtras?; collapsible?; className?; baseClass?; rootData?; toolbar?; rootRef?; openAnchor?; openNonce? }`; `ReaderSection { anchor; nodeKey; quoteKeys?; title; meta?; latin; english; sectionClass?; beforeText?; afterText?; headingOnly? }`; `SelectionAction { kind: 'meaning'\|'similar'\|'crossrefs'; term: string; nodeKey: string \| null }`; `MenuContext { term; nodeKey; line: number \| null; close() }` |
| `MeaningPanel` | comp | `src/ui/MeaningPanel.tsx:26` | S | concordance + vector exegesis grouped by concept; human references (`humanRef`: section — feast title · readable source) with click-through in-context open; LLM slot labelled | props `{ db, action, onClose, onOpenKey }` |
| `CalendarView` | comp | `src/ui/CalendarView.tsx:1` | S | perpetual month grid; P-D adds indicator dots (`.cal-dot`), status chips (`.cal-status--*`), theme-span bars (`.cal-themespan`) | props `{ db, selected, onPick }` → P-D adds `sidecar: SidecarDb \| null`, `onOpenPlanner?: (iso: string) => void` |
| `OfficeView` | comp | `src/ui/OfficeView.tsx:22` | ✅ | loop line + `buildHour` entries mapped to `ReaderSection[]` (rubric entries → `headingOnly`) and rendered by `SectionReader` with `baseClass="reader office-reader"`. The private `OfficeText` renderer and its duplicate `bangLineClass` are gone; the Breviary gets the echo, flyout and context menu as a consequence (BUGS #2, #10). | props `{ db, day, hour, onHour, sidecar?, onAction?, onCapture? }` |
| `PlannerView` | comp | `src/ui/PlannerView.tsx:1` | P-D | homily-planner (priest) / journal (laity) mini-app: month grid + theme painting + status colors; opens `HomilyEditor` overlay | props `{ db, sidecar, mode: UserMode, initialDate?: string }` |
| `HomilyEditor` | comp | `src/ui/HomilyEditor.tsx:1` | P-D | split-pane editor: day/season/readings header, markdown body, anchored passages, base-vs-year toggle | props `{ db, sidecar, mode: UserMode, day: DayInfo, onClose: () => void }` |
| `ThemePicker` | comp | `src/ui/ThemePicker.tsx:1` | P-E / GL.1 | Settings Appearance family × mode picker and independent Frosted glass checkbox; shared persistence helpers | props `{ sidecar: ThemeSettingsStore \| null }` |
| `styles.css` tokens | CSS | `src/styles.css` | S/P-E | semantic tokens (§4 d.13); `html[data-theme='…'][data-mode='…']` blocks; `@media print` (P-F) | `--surface --surface-2 --ink --ink-soft --accent --pane-latin-bg --pane-english-bg --rail-bg --card-border` |

### Native, tests, CI

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| `load_corpus` | Tauri cmd | `src-tauri/src/lib.rs` | S | embedded corpus bytes on desktop and Android | `#[tauri::command] fn load_corpus() -> tauri::ipc::Response` |
| `load_sidecar` / `save_sidecar` | Tauri cmds | `src-tauri/src/lib.rs` | S | sidecar file under the resolved storage root (decision 22 `scopeDir` param; desktop joins org-common `mba.robin` as app-dir sibling, mobile stays sandboxed); load falls back to the legacy pre-namespace path | `load_sidecar(scope_dir?) -> Option<Vec<u8>>`, `save_sidecar(bytes: Vec<u8>, scope_dir?) -> Result<(), String>` |
| tests | node:test | `tests/{computus,embed,massOrdo,ingest,normalize,conceptSearch,office,mapStrip}.test.ts` | S | 44 passing (2026-07-11); P-phases add `tests/officeTexts.test.ts`, `tests/sidecarDb.test.ts`, `tests/shareLink.test.ts` | `npm test` |
| CI | workflow | `.github/workflows/build-all-platforms.yml` | S | web/NSIS/deb+AppImage/APK | — |
| `.gitattributes` | config | `.gitattributes:1` | S | `VENDORED/** -diff -merge linguist-vendored`; `missal.db binary` | — |

### Bible + Accompaniment plane (v0.4, §7.6 — status P-S)

Supersessions within the entity table: `PlannerView`/`HomilyEditor` (P-D) are **absorbed** into the exposure surfaces below (`HomilyPlanner` is PlannerView's evolution; `AccompanimentEditor` replaces HomilyEditor's markdown body with rich text); §7 sidecar tables `homilies`/`journal_entries`/`theme_spans` are superseded by `accompaniments`+`occurrences` (§7.6 DDL; `annotations` migrates in); `FeatureId`/`FEATURE_GATES` (P-G) gains gates rather than a parallel controller; `shareLink.ts` (P-F) gains routes rather than a parallel deep-link module.

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| `ingest-bible` | Node script | `scripts/ingest-bible.mjs:1` | P-S | Pass 4: Bibles → book/chapter/verse nodes, text_blocks, HAS_CHAPTER/HAS_VERSE + CITES edges, verse FTS + embeddings, reading plans; fills become verse refs | invoked from `ingest-corpus.mjs`; §7.6 |
| `BOOK_MAP` | const | `scripts/ingest-bible.mjs` | P-S | 73-book canonical mapping | `{ key, drName, vulName, abbrev, chapters }[]` |
| `reading_plans` / `plan_day` | tables | `assets/missal.db` | P-S | daily reading programming (liturgical-year + whole-Bible) | `plan_day(plan_id, ord, verse_refs JSON)` |
| `CorpusDb.getBooks` / `getChapter` / `getVerseRange` / `citationsOf` | methods | `src/core/data/corpusDb.ts` | P-S | Bible plane query surface | `getBooks(): {key,title,chapters}[]`, `getChapter(book, ch): SectionText[]`, `getVerseRange(ref): SectionText[]`, `citationsOf(nodeKey): CrossRef[]` |
| `SIDECAR_SCHEMA_SQL_V2` / `SidecarDb` (v2) | const/class | `src/core/accompaniment/store.ts:1` | P-S | sidecar SQLite v2 (§7.6 DDL) — accompaniments, occurrences, lore, sidecar_embeddings, parish_profile, reading_progress; annotation migration on first open | `SidecarDb.open(bytes|null)`, `list(exposure, filter?)`, `save(acc)`, `remove(id)`, `export(): Uint8Array` |
| `Accompaniment` / `OccurrenceSelector` / `Exposure` | types | `src/core/accompaniment/types.ts:1` | P-S | the one object, four exposures (§7.6) | per §7.6 DDL; `Exposure = 'journal'\|'homily'\|'study'\|'newsletter'` |
| `accompanimentsForDay` / `forAnchor` / `matchesSelector` | fns | `src/core/accompaniment/resolve.ts:1` | P-S | selector → concrete dates via computus; anchored + longitudinal queries | `accompanimentsForDay(db, sidecar, iso): Accompaniment[]` |
| `AccompanimentEditor` | comp | `src/ui/AccompanimentEditor.tsx:1` | P-S | one rich-text editor for all exposures (CKEditor 5 GPL; `body_html` source of truth, `body_pm` legacy; token-mapped theme in `src/ui/richtext/richtext-theme.css`) | props `{ sidecar, acc: Accompaniment \| null, day?: DayInfo, onClose }` |
| `BibleView` | comp | `src/ui/BibleView.tsx:30` | ✅ | book/chapter navigation + atlas modes; the chapter renders as ONE line-parallel `ReaderSection` (verse *n* = line *n*-1) through `SectionReader`, so every alignment works on scripture as on the Mass. Verse-anchored annotations survive via `quoteKeys`; "Copy verse link" is a `menuExtras` item. Its duplicate Menu/echo/callout copy is deleted. | props `{ db, focusRef, focusNonce, onAction, sidecar?, onCapture?, onOpenKey }` |
| `JournalView` / `HomilyPlanner` / `StudyBuilder` / `NewsletterDesk` | comps | `src/ui/{JournalView,HomilyPlanner,StudyBuilder,NewsletterDesk}.tsx:1` | P-S | exposure surfaces (§7.6); NewsletterDesk institutional-gated, parish_profile masthead | each `{ db, sidecar, day? }`; NewsletterDesk behind `EntitlementGate feature='newsletter-desk'` |
| `FeatureId` additions | type | `src/core/entitlements/index.ts` | P-S | extends P-G gate map | adds `'companion'\|'companion-hosted'\|'newsletter-desk'`; RC entitlement ids `companion_ondevice`, `companion_hosted`, `institutional` |
| `SharePayload` routes | type | `src/core/share/shareLink.ts` | P-S | extends P-F deep links | adds `#/verse/<book>/<ch>/<v>`, `#/acc/<id>`, `#/day/<iso>` |
| `reusable-chatbot` core — `IInferenceEngine` / `ChatController` / `turboquant-policy` | interface/classes | `reusable-chatbot/core/{engine-types,chat-controller,turboquant-policy}.ts:1` | P-S | swappable TurboQuant inference on every viable platform (WebGPU TQ-KV / WASM-SIMD fallback / native `atomic-llama-cpp-turboquant` / Android NDK); models from the Atomic Chat catalogs fused with `probe()` truth; KV owned by the engine — no tensors across postMessage, no per-token IPC | `IInferenceEngine { probe(): Promise<EngineCapabilities>; init(config): Promise<SessionId>; generate(session, req, signal?): AsyncIterable<TokenEvent>; batchScore(session, req): Promise<Float32Array>; kvStats(session); reset(session); close(session) }` |
| `CompanionMemory` | class | `src/core/companion/memory.ts:1` | P-S | lore docs + distillation loop + vector recall over sidecar_embeddings (§7.6) | `assemble(ctx): string`, `distill(newItems): Promise<void>`, `recall(query, k): MemoryHit[]` |
| `ChatView` (badge-porthole default) | comp | `src/ui/ChatView.tsx:1` | P-S | intercom-style animated badge (kintsugi/natally style; occasional cross-sign/wave idles) expanding to fully dockable/resizeable chat — dock-left/right, floating, inline, fullscreen, mobile sheet; save-insight → accompaniment(`generated`) | props `{ db, sidecar, day, position }` |
| `MissalWidgetProvider` | Kotlin class | `src-tauri/gen/android/app/src/main/java/mba/robin/sanctissimissa/widget/MissalWidgetProvider.kt:1` | P-S | home-screen widget: today's feast + readings, deep-link intent | AppWidgetProvider; data JSON in app files, daily refresh |
| `VENDORED/haydock/` | vendored corpus | `VENDORED/haydock/PROVENANCE.md` | P-S | public-domain DR commentary, verse-keyed; read-only layer in BibleView; `vendored` material in StudyBuilder | vendoring regime: provenance lock before assimilation |
| tests | node:test | `tests/{bible,accompaniment}.test.ts` | P-S | ingest counts (73 books, canon verse counts, Gen 1:1 exact, CITES spots); selector resolution incl. moveable feasts across year boundaries; migration | `npm test` |

### Presentation & meaning plane (v0.5, §7.7 — status P-T)

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| `dialogueClass` | fn | `src/core/text/dialogue.ts:1` | P-T | line-prefix → liturgical text-role class (render-level only; corpus text untouched) | `dialogueClass(line: string): 'dialogue-p' \| 'dialogue-s' \| null` (`V.`/`℣.`/`P.` → p; `R.`/`℟.`/`S.` → s) |
| `--card` / `--card-shadow` / `--rubric` / `--dialogue-p` / `--dialogue-s` | CSS tokens | `src/styles.css` | P-T | card-surface + text-role tokens, defined in every family block | — |
| `sanctissimissa` theme blocks | CSS | `src/styles.css` | P-T | `html[data-theme='sanctissimissa'][data-mode='light'\|'dark']` token blocks per §7.7 | — |
| `BilingualText` | comp | `src/ui/BilingualText.tsx:1` | P-T | shared bilingual renderer (extracted from ReaderView TextBlock): columns \| interleaved; text-role classes; echo/quote marks | props `{ latin: string \| null; english: string \| null; quotes?: string[]; echoLine?: number; layout: 'columns' \| 'interleaved' }` |
| `useNarrow` | hook | `src/ui/BilingualText.tsx` | P-T | matchMedia width probe driving the interleave switch | `useNarrow(px?: number): boolean` (default 1100) |
| `.bilingual-interleaved` | CSS | `src/styles.css` | P-T | interleaved pair styling: `.il-la` bold `--ink`; `.il-en` indent 1.1em italic `--ink-faint`; pair gap | — |
| `Clause` / `splitClauses` / `bestClause` | type/fns | `src/core/vector/clause.ts:1` | P-T | clause segmentation + best-clause-vs-query via `embedText` cosine | `Clause { text; start; end }`, `splitClauses(text: string): Clause[]`, `bestClause(text: string, query: string): (Clause & { score: number }) \| null` |
| `SimilarityGlyph` | comp | `src/ui/SimilarityGlyph.tsx:1` | P-T | icon-sized radial SVG: query center, hit dot radius ∝ (1−score), siblings ghosted; score → tooltip | props `{ score: number; siblings: number[]; size?: number }` |
| `IMAGERY_CONCEPTS` | const | `src/core/ontology/concepts.ts` | P-T | ~15 imagery/metaphor/typology concepts (§7.7 list) merged into the exported taxonomy | same shape as existing `CONCEPTS` entries |
| `Pericope` / `PERICOPES` / `SCENARIO_CLUSTERS` | type/consts | `src/core/ontology/parallels.ts:1` | P-T | curated Gospel-parallel spine + scenario clusters | `Pericope { id: string; title: string; cluster: string; refs: { Matt?: string; Marc?: string; Luc?: string; Joann?: string } }` (keys = BOOK_MAP canonical Gospel keys) |
| `App.railOverride` / `railCollapsed` / `toggleRail` | state | `src/App.tsx:47` | ✅ | one-breakpoint shell: the rail collapses to icons at the same width the bilingual reader collapses (1100). `railOverride` is the user's explicit hold-open/hold-collapsed and wins over the viewport until toggled again; `data-rail` on `.app` drives the CSS so the override can win against a media query | `railOverride: 'open' \| 'icons' \| null` |
| `App.dayFlyout` | state | `src/App.tsx:56` | ✅ | in icon mode the day chip becomes a calendar button whose picker flies out over the main area (`.day-flyout`), because a date input and a feast name cannot render in 64px (BUGS #3) | `boolean` |
| `AboutProse` / `inline` | comp/fn | `src/ui/AboutView.tsx:13` | ✅ | About prose splits on BLANK lines, not every newline (which emitted an empty `<p>` per blank line); bullet runs become real lists with one nesting level; `**bold**` renders | `AboutProse({ text: string })` |
| `content/origin-story.md` | tracked content | `content/origin-story.md` | ✅ | the operator's own account, imported verbatim at build time via `?raw`. There is deliberately NO fallback string: a missing file fails the build, because a placeholder here would publish fabricated biography. Replaces the invented "St. Android of the Circuits" origin | consumed by `ABOUT_CONTENT.origin` |
| `DOCS/CHANGELOG.md` / `readChangeNotes` | build input | `DOCS/CHANGELOG.md`, `scripts/collect-artifacts.mjs` | ✅ | change notes are a build INPUT: the `## v<version>` section is parsed into `change_notes {source, present, heading, highlights[], markdown}`, embedded in the JSON manifest and as `<change_notes>` in the XML, and written out as `RELEASE_NOTES-v<version>.md`. A missing section yields empty notes that say so — it does NOT fall back to boilerplate, which is how every release since v0.5 silently reprinted the same hardcoded paragraph | manifest schema stays `mba.robin.release-manifest.v1`: the field is additive, so existing CC8 consumers keep working |
| `windows-msi` / `windows-msix` stages | release stages | `scripts/release-state.mjs:186` | ✅ | the installers are part of `build:release` rather than produced out of band; skipped with a clear log on non-Windows hosts because WiX and winapp do not cross-build (BUGS #7) | `STAGE_ORDER` = test · web · linux · windows · windows-msi · windows-msix · android-debug · android-release · symbols · collect |
| MSIX package identity | build contract | `scripts/stamp-version.mjs`, `Package.appxmanifest` | ✅ | `Identity/@Version` = `MAJOR.MINOR.0.0`. Appx parts must be ≤ 65535 and the Store requires revision 0, but display BUILD is `epoch-minutes % 100000` — so ~a third of builds would mint a package Windows rejects outright. MINOR is the monotonic per-release quantity, exactly as for Play's `versionCode` | stamped by `npm run stamp`; nothing stamped it before, so it sat at 1.24.37311.0 |
| `AtlasMode` / `ScriptureAtlas` | type/comp | `src/ui/ScriptureAtlas.tsx:1` | P-T | imagery + parallels navigation modes hosted by BibleView's mode switch | `AtlasMode = 'canonical' \| 'imagery' \| 'parallels'`; props `{ db: CorpusDb; mode: AtlasMode; onOpenKey: (k: string) => void }` |
| `CorpusDb.commentaryFor` / `conceptVerseCounts` / `chapterCiteCounts` | methods | `src/core/data/corpusDb.ts` | P-T | interpretive-layer + atlas query surface | `commentaryFor(book: string, ch: number, verse?: number): SectionText[]`, `conceptVerseCounts(): { conceptId: string; label: string; count: number }[]`, `chapterCiteCounts(book: string): Map<number, number>` |
| `NucleusAuthorityKind` / `NucleusSourceManifest` | type/interface | `src/core/data/types.ts` | P-T | source role + exact-edition provenance; authority is displayed/faceted, never added to relevance score | `NucleusAuthorityKind = 'scriptural-commentary' \| 'catechesis' \| 'magisterium' \| 'patristics' \| 'scholastic-theology' \| 'spiritual-classic' \| 'encyclopedic'`; `NucleusSourceManifest { id: string; label: string; authorityKind: NucleusAuthorityKind; workDate: string; editionDate: string; translationDate: string \| null; languages: string[]; translator: string \| null; publicationPlace: string; rightsBasis: string; provenanceUrl: string; sha256: string; moduleId: string }` |
| `InterpretiveNucleus` / `CorpusDb.interpretiveNucleiForText` | interface/method | `src/core/data/types.ts`; `src/core/data/corpusDb.ts` | P-T | atomic source nuclei that organize similarity candidates; Haydock is the first active provider; manual tags optional | `InterpretiveNucleus { key: string; title: string; clause: string; queryScore: number; anchors: string[]; concepts: { conceptId: string; label: string }[]; source: string; authorityKind: NucleusAuthorityKind }`; `interpretiveNucleiForText(text: string, opts?: { k?: number; sources?: string[] }): InterpretiveNucleus[]` (default `k=5`; source record shortlist ≥ `k*4` → `bestClause`; descending queryScore then key) |
| `NucleatedSimilarityHit` / `NucleatedSimilarityGroup` / `NucleatedSimilaritySet` | interfaces | `src/core/data/types.ts` | P-T | lossless atomic presentation model over the requested raw candidate horizon | `NucleatedSimilarityHit { hit: SimilarHit; clause: string; nucleusKey: string \| null; nucleusAffinity: number; contextScore: number }`; `NucleatedSimilarityGroup { nucleus: InterpretiveNucleus \| null; label: string; representatives: NucleatedSimilarityHit[] }`; `NucleatedSimilaritySet { candidateCount: number; groups: NucleatedSimilarityGroup[]; tail: NucleatedSimilarityHit[] }` |
| `CorpusDb.nucleatedSimilarToText` | method | `src/core/data/corpusDb.ts` | P-T | context-first nucleus groups plus complete inspirational tail; never discards a raw candidate | `nucleatedSimilarToText(text: string, opts?: { candidateK?: number; nucleusK?: number; excludeKey?: string }): NucleatedSimilaritySet` (defaults 64/5; `contextScore=.7*queryScore+.3*nucleusAffinity`; ≤5 groups × ≤3 representatives; every raw candidate occurs exactly once in groups or tail; stable key ties; concept-group fallback when nuclei empty) |
| `ingest-commentary` / `COMMENTARY_SOURCES` | script/const | `scripts/ingest-commentary.mjs:1` | P-T | `VENDORED/<source>/` → `commentary:` nodes + `COMMENTS_ON` edges + embeddings + FTS (§7.7) | invoked from `ingest-corpus.mjs`; `COMMENTARY_SOURCES: { id, dir, label, parse }[]` |
| `VENDORED/catena-aurea/` | vendored corpus | `VENDORED/catena-aurea/PROVENANCE.md` | P-T | Catena Aurea (Newman tr., PD), verse-keyed patristic chains; parallels cross-check source | vendoring regime: provenance lock before assimilation |
| `JournalSidecar` | comp | `src/ui/JournalSidecar.tsx:1` | P-T | capture workspace pane (§7.7): source block, `AccompanimentEditor` embed, connections, destinations, toast | props `{ db: CorpusDb; sidecar: SidecarDb; capture: { quote: string; quoteAlt?: string; anchor: string \| null }; day: DayInfo \| null; onClose: () => void; onOpenKey: (k: string) => void }` |
| `ConnectionsPanel` | comp | `src/ui/JournalSidecar.tsx` | P-T | why-bridge + evidence-chip connection cards over corpus vectors + own accompaniments + commentary | props `{ db; sidecar; text: string; anchor: string \| null; onAddSource: (k: string) => void; onOpenKey }` |
| `AccompanimentEditor.themeSuggestions` | prop | `src/ui/AccompanimentEditor.tsx` | P-T | non-blocking automatic concept suggestions derived from Haydock nuclei; clicking persists a manual override/tag, ignoring them does not disable nucleus surfacing | `themeSuggestions?: { value: string; label: string; evidence: string }[]` |
| tests | node:test | `tests/{clause,parallels,interpretiveNuclei}.test.ts` | P-T | clause argmax determinism; pericope integrity; Haydock nucleus source/filter, clause atomicity, stable rank, verse/concept evidence | `npm test` |

### Stanza B-U repair follow-ups (2026-07-18, status P-U)

Closes the documented residual work after Stanza R: the BA.2 `[/]` remainder, BB.3 `[/]` remainder, BM.3 DR-gap finding, OB.4 `[/]` golden battery, and A4/W3 Playwright gates. **Single-re-ingest contract:** BM.3F completes the vendored Douay-Rheims source and validates via output-path dry-run (commits NO `assets/missal.db`); BA.2R performs the one and only `assets/missal.db` regeneration of Stanza B-U, covering both the DR gap and BA.2's two ingest-side changes (fill-as-verse-reference + REVERSE-fill). BB.3R and OB.4 are pure frontend / test-only and dispatch in parallel with either ingest task.

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| `VENDORED/douay-rheims/` (complete) | vendored corpus | `VENDORED/douay-rheims/PROVENANCE.md` | P-U | BM.3F: gap-completed Douay-Rheims JSON (Num 36, Jos 23–24, Judg 18–21, Ruth 3–4, Judith 12–16, Esth 11+, Eccli 49–51, …) so the 865 Haydock records BA.1 stranded as ingest skips resolve `COMMENTS_ON` verse anchors | vendoring regime: provenance lock before assimilation (INC-15); local modification log records the gap-fill source(s); the prior xxruyle/Bible-DouayRheims snapshot retained as base |
| `linkOrphanCitationFills` | fn | `scripts/ingest-corpus.mjs` (post-Bible-plane pass, before `VACUUM`) | P-U | BA.2R (a): for every section whose `!Citation` directive was gap-filled by `fillOrphanCitations`, emit `CITES` edges from the section to each verse node in the parsed citation range (meta `{ citation, quality: 'fill' }`), deduped against BA.1's existing CITES edges; the in-text verse copy stays (Decision 5 — displayed text normative); section node `meta.filledKind='verse-ref'`, `meta.verseRefs: string[]`; the corresponding FillLog row's `preview` becomes the cited verse node keys and `resolution` becomes `'verse-ref'` | `(db, pendingFillCites: { srcSectionKey: string; citation: string; verseRefs: string[] }[], verseNodeId: Map<string, number>): { citesEdges: number; deduped: number }` |
| `reverseFillFromCites` | fn | `scripts/ingest-bible.mjs` (after the existing CITES pass, before `COMMIT`) | P-U | BA.2R (b): for every `CITES` edge with `meta.quality='exact'` whose target verse node has `text_blocks.latin IS NULL` (vul.tsv lacks Tob/Judith/Sap/Eccli/Bar), copy the citing section's `latin` into the verse's `latin`, mark the verse node `meta.filled=true` + `meta.filledFrom='liturgy:<path>#<section>'`; tallied per-book | `(db): { reverseFilled: number; perBook: Record<string, number> }` |
| `JournalView.focusAccId` / `onFocusConsumed` | prop additions | `src/ui/JournalView.tsx` | P-U | BB.3R: deep-link focus hook — when `focusAccId` matches an entry id, clear filters, open `AccompanimentEditor` inline (`editingId=focusAccId`), `scrollIntoView` the card (`id="acc-card-<id>"`); `onFocusConsumed` lets App clear its pending state | `focusAccId?: string \| null`; `onFocusConsumed?: () => void` |
| `App.pendingAccId` | state | `src/App.tsx` | P-U | BB.3R: holds the `#/acc/<id>` accompaniment id from the boot deep-link effect until `SidecarDb.open()` resolves; passed to `JournalView` as `focusAccId`; cleared via `onFocusConsumed`; hash is replaced off `location` so refresh does not re-trigger | `useState<string \| null>(null)` |
| `OfficeEngine.appendPaschalAlleluia` | private method | `src/core/office/engine.ts` | P-U | OB.4E (a): during Paschaltide (`weekKey` starts with `'Pasc'`) append `, allelúja.` (single form post-octave, `/^Pasc[1-9]/`) or `, * allelúja, allelúja.` (double form in Easter octave proper, `/^Pasc0/`) to antiphon text and to the opener `&Alleluia` macro expansion — porting DO `LanguageTextTools.pm::ensure_single_alleluia` / `ensure_double_alleluia` (`VENDORED/.../LanguageTextTools.pm:78-110`); no-op when text already ends with `alleluia` (case-insensitive, trailing-punct-trimmed) or outside Paschaltide. Applied to psalmody antiphons in `psalmEntries` before the `Ant. ` prefix, to gospel-canticle antiphons in `canticum`, and to the opener in `expandBlock` | `(text: string \| null, lang: 'la' \| 'en'): string \| null` |
| `OfficeEngine.easterOctaveGradual` | private method | `src/core/office/engine.ts` | P-U | OB.4E (b): during the Easter octave (`/^Pasc0/.test(weekKey)`) emit the `Hæc dies * quam fecit Dóminus` gradual-antiphon entry after psalmody and before the Capitulum block; source chain `Horas/Tempora/Pasc0-<n>:[Ant 43\|Ant 41]` → `Psalterium/Special/Major Special:Hæc dies` → synthesized from `[Versum 2]`; entry title matches `/Hæc dies\|Haec dies/` so OB.4 O-11 can find it; returns `[]` outside the octave; emit once per Lauds/Vespers | `(): OfficeEntry[]` |
| `OfficeEngine.ferialPreces` | private method | `src/core/office/engine.ts` | P-U | OB.4E (c): for Advent/Septuagesima/Lent ferias (`season ∈ {Advent, Pre-Lent, Lent}` AND `dow !== 0` AND `rank < 2`) emit the ferial Preces entry — `Psalterium/Special/Preces:Preces feriales Laudes \| Vespera \| Prima \| minora` per hour; wired to the `#Preces Feriales` skeleton heading (`horas/Ordinarium/Laudes.txt:35`) which today falls through `expandBlock` unreached; returns `[]` on feasts/Sundays/outside penitential seasons; no invented text | `(): OfficeEntry[]` |

## 9. Open questions resolved

1. **Where does Office text assembly live?** In the data layer (`officeTexts.ts`), not in `OfficeView` — keeps the collinear rule (decision 1) and testability (`tests/officeTexts.test.ts` runs headless).
2. **Reuse ReaderView for the Office or extract?** Extract `SectionReader`; `ReaderView` and `OfficeView` become thin entry-assemblers (decision 12). Duplicating the annotation/menu machinery was the rejected alternative.
3. **Sidecar persistence on web?** Single-blob IndexedDB write of the exported sql.js image, debounced — simplest crash-safe option without adding a dependency; OPFS rejected (Safari friction), localStorage rejected (size).
4. **Homily yearly recycling model?** Base row (`year IS NULL`) + per-year overlay rows sharing `liturgical_key` (decision 11), not copy-on-write duplicates.
5. **Do lore callouts gate on entitlements?** No — lore is core content; `FEATURE_GATES` covers planner/journal/themes-premium/export/share/office and ships all-`null` anyway (G3).
6. **Theme count.** Plan says "6 families × light/dark" and also "twelve themes" — resolved as 6 × 2 = 12 (family list in `ThemeFamily`). *Amended 2026-07-14 (§7.7):* + `sanctissimissa` ⇒ 7 × 2 = 14; the v0.5 wave shipped token blocks for `skeuomorphic` + `sanctissimissa` only. *Superseded by §10/BX.3:* all retained families become token-complete and `hello-word-glow` becomes the eighth family (8 × 2 = 16 family/mode pairs).
7. **SUPERSEDED (operator, 2026-07-06) — full office engine is IN SCOPE.** The original v0.2 carve-out ("pattern-based assembly; engine is backlog") was rejected: generating the complete Divine Office **is the product**. §7.5 is the binding contract; `HOUR_SECTION_PATTERNS` assembly survives only as the engine's proper-section selection layer, never as the shipped depth. The "no invented content" rationale was a category error — the engine deterministically *reckons* offices; implementing that reckoning (schema + population + directive interpretation) is the spec.
8. **Shared-file ownership under parallel dispatch.** Exactly one CHECKLIST task owns each shared shell file (`src/App.tsx` → APP.1; `src/styles.css` → E2; `src/ui/SectionReader.tsx` created by B3.1 with APP.2 as its same-worktree follow-up) so the whole wave dispatches concurrently without merge collisions (I-22 axis 1). *Amended 2026-07-14 for the v0.5 wave:* `src/styles.css` → **BJ.2** (token refactor + `sanctissimissa` blocks + every §7.7 CSS block — interleave, glyph, atlas, workspace); `src/App.tsx` → **BO.3** (integration: ThemePicker mount, `View` additions, `#/acc/` route); `src/ui/ReaderView.tsx` → **BK.1** (BilingualText extraction) with BO.1 (ctx-menu capture) as its same-worktree follow-up; `src/ui/BibleView.tsx` → **BN.1** (atlas modes + commentary layer) with BO.1's Bible half as follow-up.
9. **Gospel-parallels data source (operator, 2026-07-14).** Vendor the public-domain interpretive sources of `DOCS/ScripturalReferences-PublicDomain.md` (this wave: Haydock + Catena Aurea) rather than embedding-only derivation or a third-party synopsis dataset; the curated `PERICOPES` spine is cross-checked against the vendored Catena during ingest, embeddings supply complementarities only.

## 10. Out of scope (v0.2)

- Fine-tuned ecclesiastical-Latin LLM behind the Meaning panel (labelled slot stays).
- Real sentence-transformer embeddings (schema is ready; not swapped).
- Actual multi-device/parish sync transport (sidecar schema is sync-*ready*; no server ships). Design: `DOCS/PEER-SIDECAR-SYNC.md` (DHT-primary; billing identity only).
- Entitlement tier decisions and any paid gating (map ships all-`null`); the BTCPay/Woo bridge *implementation* (spec doc only).
- Full corpus browser / cross-corpus navigation beyond same-day sections (v0.1 Phase-5 backlog item).
- External-manual role lenses (M-C, detailed server choreography, laity postures from a St. Stephen's-type ceremonies manual) — release ships the DO-provided role granularity (§7.5 `role_rubrics`); manual vendoring + transcription is next-major (operator, 2026-07-06).
- Signed Android store builds (tracked in CHECKLIST v0.1 Phase 5 / signing SOP).

---

**Attestation (2026-07-06, second re-attestation).** Amended per operator direction: §7.5 office-generation plane added (full DO-engine-equivalent construction IN scope — decision 7 superseded), `role_rubrics` at DO-provided granularity, S/A/C missing-material resolution routes (scripture-first primary), presentation tray, supplied-content tokens; §10 office carve-out removed. Status header's "v0.2" now denotes this complete contract including the office plane (labelled P-O in the entity table).

**Attestation (2026-07-12, third re-attestation).** Amended per operator direction (this session): §7.6 Bible + Accompaniment plane added (v0.4, labelled P-S in the entity table) — vendored Bibles promoted to first-class graph citizens (book/chapter/verse nodes, CITES edges, fill-normalization boundary), the one-object/four-exposures Accompaniment unification (superseding §7's `homilies`/`journal_entries`/`theme_spans` split and absorbing P-D `PlannerView`/`HomilyEditor`), sidecar-as-SQLite v2 with lore + vector memory, journey-companion CompanionEngine with SOUL.md-style CompanionMemory, entitlement vocabulary (`companion_ondevice`/`companion_hosted`/`institutional`), free-form theme selectors, ParishProfile header space, Haydock commentary vendoring, deep-link address layer, Android widget.

## 9. v2.17 correction wave and shared Companion evolution (2026-07-14)

The annotated requirements sources are
`DOCS/StAndroidsMissal Three Fixes 2026-7-14 at 8.34.40 PM.pdf` and
`DOCS/ThreeFixes-to-Text-Selection-Vector-search-resullts-14jul2026-20h50.png`.
The immediate v2.17 wave corrects bilingual selection and result rendering. It
does not wait for the later Latin-analysis, entitlement, Companion, voice, or
media-generation modules.

### 9.1 Immediate entity table (binding for CHECKLIST stanza B-S)

| Entity | Type | File:line | Role | Key signatures / fields |
|---|---|---|---|---|
| `PhraseSelectionInput` / `PhraseAlignment` / `alignPhrase` | types/fn | `src/core/text/align.ts:14` | corpus-attested live range alignment: use the exact source language, paired-line index and character endpoints (not a first text match), derive counterpart token anchors through `wordEcho`, and map partial boundary tokens by normalized grapheme proportion; deterministic positional fallback stays inside the paired line | `PhraseSelectionInput { srcLang, idx, start, end }`; `PhraseAlignment { srcLang, idx, srcLine, srcStart, srcEnd, dstLine, dstStart, dstEnd, countsMatch, method: 'attested-anchors'\|'positional-fallback' }`; `alignPhrase(db, block, selection:PhraseSelectionInput): PhraseAlignment \| null` |
| `SelectionEcho` | type | `src/ui/BilingualText.tsx:79` | visual counterpart phrase range; native DOM selection remains on the dragged side because browsers expose one selection, while the counterpart is marked in real time | `{ lang: 'latin'\|'english'; line: number; start: number; end: number }` |
| `TextLines.selectionEcho` / `BilingualText.selectionEcho` | props | `src/ui/BilingualText.tsx:87` | renders only the aligned counterpart phrase as `mark.selection-echo`; line-level `.xlate-echo` remains the fallback/context band | optional `selectionEcho?: SelectionEcho` |
| `ReaderView.livePhraseEcho` | state/effect | `src/ui/ReaderView.tsx:75` | on every `selectionchange`, identify language/line/text, call `alignPhrase`, and update the other pane without opening the context menu; collapsed/empty selections clear it | `SelectionEcho \| null` |
| `BibleView.livePhraseEcho` | state/effect | `src/ui/BibleView.tsx` | **BS.1R2 (mandatory).** The §9.1 echo contract binds *every* bilingual reader surface. BibleView renders the paired Latin/English verse through the same `TextLines`/`BilingualText` components (BK.2 verse-pair granularity), so on every non-collapsed in-verse `selectionchange` it computes the exact `PhraseSelectionInput` from the DOM `Range` endpoints, calls `alignPhrase`, and sets the result's destination range (`dstStart`/`dstEnd`, consumed — never discarded) as a `SelectionEcho`; the whole-verse `echoVerse` hover band and the exact native source `Selection` stay independent; clears on collapse / cross-verse / outside-root / missing translation; no second DOM `Selection` | `SelectionEcho \| null`; both bilingual render panes (Latin column, English column, interleaved `BilingualText`) receive `selectionEcho={livePhraseEcho ?? undefined}` |
| `BilingualResultText` / `buildBilingualResult` | type/fn | `src/core/text/bilingualResult.ts:1` | selects the query-matching primary language, closest clause, exact query spans, and same-line counterpart for concordance/vector/nucleated results | `BilingualResultText { primary, primaryLang, companion, companionLang, matchSpans }`; `buildBilingualResult(block, query): BilingualResultText` |
| `ResultSnippet` | comp | `src/ui/ResultSnippet.tsx:1` | one safe React result renderer shared by concordance, vector, nuclei, and long tail; no `dangerouslySetInnerHTML` | props `{ result: BilingualResultText }`; matched phrase renders `<mark className="result-query"><strong><em>…</em></strong></mark>`; companion renders `.result-companion` |
| `ConcordanceHit.latin` / `.english` | fields | `src/core/data/types.ts` + `src/core/data/corpusDb.ts:754` | hydrate both stored languages for each literal hit so reciprocal companion rendering never re-queries in UI | `latin: string \| null; english: string \| null` |

Binding behavior: selecting Latin or English highlights the corresponding phrase
on the other side as the pointer moves; result cards emphasize the matching
phrase with bold italic marker treatment; every result shows the other language
immediately beneath, indented, lighter and italic. Missing translations degrade
to primary-only. Context-first nuclei remain first and every remaining result
stays in the accessible long tail.

**Operator clarification (2026-07-14, supersedes BO.1's persistent-highlight
menu wording and BS.1's text-only lookup).** Reciprocal highlighting is always
the default during native cursor drag. Every `selectionchange` while extending,
contracting, or reversing the range updates the other language. The native side
keeps its exact character endpoints; the visual counterpart never expands to a
whole line. A boundary cut through a word maps to a proportional normalized
grapheme boundary inside the attested destination token. Repeated source text is
resolved by the explicit line/range, not `indexOf(term)`. Browsers still expose
only one native selection, so the counterpart remains `mark.selection-echo`.
The `Highlight both panes` context-menu action is removed from both ReaderView
and BibleView; live selection is transient and does not silently persist a
sidecar annotation. `Add to Journal/Homily notes` remains available.

### 9.2 Ecclesiastical Latin analysis (staged, nonblocking)

`LatinAnalysisEngine` consumes a selected Latin phrase and returns
`LatinAnalysis { tokens: MorphologicalToken[]; syntax; idiom; style; ecclesiasticalUsage; sources[] }`.
Each `MorphologicalToken` names surface form, lemma, morphemes, part of speech,
case/number/gender or person/number/tense/mood/voice, syntactic role, confidence,
and source provenance. Example invariants: *quæsumus* is first-person plural
present active indicative; *Domine* is vocative singular. Automatic analysis is
never required to read, select, search, annotate, journal, or export. Exact
public-domain editions/datasets must pass the `NucleusSourceManifest` rights and
provenance audit before ingestion.

### 9.3 Entitlement boundary (staged, B-1 through B-8)

Core reader, search, annotation, rich editing, journaling, homily planning, and
all locally authored content remain functional. The gate is the rich editor's
outbound boundary: `EditorOutboundAction = 'copy'|'paste'|'export'|'print'|'share'`.
Every gate calls the single `EntitlementController.has(entitlementId)` surface;
no screen reads a processor or receipt.

Haydock is permanently included and therefore has no gate. Each other reference
module has one stable entitlement `reference_<moduleId>`. A subscription product
and a lifetime/non-consumable product both grant that same entitlement. The
all-library products grant `study_library_all`. A three-day introductory trial
is a RevenueCat/store offering granting `study_library_all`; no client clock or
manual approval controls expiry. Play builds expose Play Billing only; direct
processor adapters remain build-time absent from Play and sync server-side to RC
elsewhere. `EntitlementSyncBridge` remains production-grade per B-6.

### 9.4 Actively managed rich user lore and the shared Companion contract

Kintsugi contributes inference routing/runtime delivery; SanctissiMissa contributes
domain-aware Companion + Accompaniment integration; EnZIME contributes canonical
memory provenance, capability truth, inspectable recall and the **proffered
prosthetic polymath**. Haydock nucleation supplies the ordering invariant:
context-matching signal first, exploratory associations after it, lossless tail.

| Entity | Contract |
|---|---|
| `CompanionSession` / `CompanionTurn` | one canonical conversation/turn shared by full chat, quick question, text, speech and avatar; every event has `turnId`, sequence and timestamp |
| `InferenceBackend` / `InferenceSession` / `InferenceRouter` / `SelectionReport` | capability-probed replaceable adapters per **§7.8.2 (decision 23)**: native llama.cpp/`atomic-llama-cpp-turboquant` (desktop + Android — installed builds never require WebGPU), WebLLM worker (browser/PWA), `turboquant-wasm` CPU/WASM fallback, hosted OpenAI-compatible services (later tier), and honest offline fallback; provider claims follow a real `probe()` + smoke generation; wllama dropped (operator decision 2026-09-07); TurboQuant = per-runner KV capability (Phase 2), Bonsai/LiteRT-LM staged tiers |
| `ConversationService` / `ContextAssembler` | persistence, streaming, cancellation, citations/tools; assembles current selection/position, corpus evidence and lore without exposing provider details |
| `MemoryItem` / `MemorySource` / `MemoryRevision` / `MemoryEdge` | canonical, source-linked, revisioned user lore with explicit entity/topic/causal/contradiction/supersession relationships |
| `MemoryWorkbench` | inspect, edit, pin/promote, demote, merge, supersede, forget, export and rebuild; forgetting removes the item from retrieval immediately |
| `LoreRecallBundle` / `LoreUsageTrace` | every turn runs top five vector recall and top five explicit graph/ontology recall in parallel; duplicates merge but retain both reasons; IDs, scores, paths, dates and provenance enter context; model may use none/some/all; actual use/citation is recorded |
| `AssociativePolicy` / `AssociationSet` / `ProfferedInsight` | focused/balanced/divergent control; sourced/inferred/speculative labels; absurd/distant analogues may yield evidence, analogy, metaphor, transferable mechanism, experiment or delightful trinket, but never masquerade as evidence |
| `LoreExchangeEnvelope` / `CrossProjectLoreBridge` | previewed, provenance-preserving export/import of user-approved lore among SanctissiMissa, Kintsugi and EnZIME; never silent shared-database mutation |
| `CompanionView` | left-rail main-screen Companion workspace: rich conversation, lore self-management, provenance/why-surfaced, associative controls and saved Accompaniments |
| `QuickQuestionLauncher` / `QuickQuestionPanel` / `OpenInCompanion` | fixed bottom-right quick-question entry; expands over any screen and promotes the exact same `CompanionSession` to the full view |

Journaling uses lore to surface resonances, tensions and unfinished threads for
inspiration. Homily work uses the same lore goal-directedly for themes,
scriptural/liturgical connections, examples and prior lines without displacing
authorship. EnZIME additionally invites labelled speculative parallels and
radical applications. Suggestions can always be ignored; no core workflow waits
for Companion output.

### 9.5 Concurrent voice/avatar transport (staged, optional)

`CompanionMediaRouter` fans mixed text/speech input into the one turn and fans
text, citations, audio and avatar events out concurrently. `DuplexVoiceSession`
is the automatic two-way path: microphone/VAD → streaming ASR → shared
`CompanionTurn` → streamed response → TTS → speaker/avatar. `EchoControl`,
`TurnDetector` and `BargeInController` provide return-audio suppression,
automatic boundaries, and cancellation of active generation/TTS.

The reference transport is Hugging Face `speech-to-speech`: modular threaded
VAD→STT→LLM→TTS and OpenAI-Realtime-compatible `/v1/realtime`. Current documented
TTS labels are Qwen3-TTS and optional Kokoro-82M. Provider/model identifiers are
configuration. Text remains fully functional without microphone, avatar,
network, quota, or any hosted service.

### 9.6 Atomic rubric-clip generation (staged, optional)

`RubricClipPipeline` ingests operator-owned reference video, segments stable
actions, extracts start/mid/end stills, maps them to rubric/concept nodes, emits
one-motion 3–5 second prompt briefs, calls a configured image-to-video provider,
rejects identity/vesture/object/posture/camera drift, and persists both approved
and rejected attempts. `RubricClipProvenance` stores source timecode/still,
prompt, seed/settings, model/Space revision, duration, approval status and human
recorded alternative. Original footage is authoritative; generated clips are
supplemental projections. The configured candidate is the operator's Wan2.2 14B
Hugging Face Space. Manual review is accommodated but automated rubric checks
must make the pipeline function without it.

### 9.7 Release-state executable correction (BT.2R)

`scripts/release-state.mjs` is a plain Node ESM executable because
`scripts/build-release.sh` invokes it as `node scripts/release-state.mjs`.
Therefore it contains no TypeScript-only syntax. `ReleaseState` is expressed as
JSDoc and the production functions are exported behind an `isMain` CLI guard so
tests import the exact implementation. `expandHomePath(value, home)` replaces
the nonexistent Node API `path.expanduser`; it handles `~` and `~/...`
deterministically and rejects unsupported `~user` syntax. `--help` is a true
nonmutating path. Tests spawn the real CLI in a hermetic fixture and must never
reimplement lock logic. §9.9 (BT.2R2) is the mandatory strict acceptance gate
that extends this contract: the BT.2R test must pass a forced strict `tsc`,
exercise `main` by import and by real-CLI spawn on every path (no literal
stand-ins), prove one stub stamp across two real calls, keep corrupt/mismatched
locks byte-identical, and gitignore `release.lock`.

### 9.8 BibleView reciprocal range echo (BS.1R2 — mandatory correction)

The §9.1 echo contract is binding for **every** bilingual reader surface, not only `ReaderView`. `BibleView` renders the paired Latin/English verse through the same `TextLines` / `BilingualText` components (BK.2 verse-pair granularity, `bible-verse` + `il-pair` data attributes), so it carries the same live reciprocal phrase echo. A first pass shipped `BibleView` selection handling that calls `alignPhrase` but discards the returned `dstStart` / `dstEnd` and instead sets only the whole-verse `echoVerse`, producing a whole-verse `.xlate-echo` band in place of the aligned phrase — a BS.1 / BS.1R reciprocity regression on the Bible surface (confirmed by fresh independent verification 2026-07-14: ReaderView exact reciprocal character-range echo passes; BibleView does not).

**Normative state.** `BibleView` declares `livePhraseEcho: SelectionEcho | null`. On every `selectionchange` whose native `Range` is non-collapsed and contained in one verse line of one language, it derives the exact `PhraseSelectionInput { srcLang, idx, start, end }` from the DOM `Range` character endpoints against that verse's source line, calls `alignPhrase(db, { latin, english }, selection)`, and converts the result's destination range — `{ lang: opposite(result.srcLang); line: dstIdx; start: result.dstStart; end: result.dstEnd }` — into the `SelectionEcho`. `dstStart` / `dstEnd` are consumed; they are never discarded and never replaced by the whole destination verse. When `alignPhrase` returns `null`, `livePhraseEcho` is `null`.

**Independence and clearing.** The whole-verse `echoVerse` (the `.xlate-echo` hover / active band) and the exact native source `Selection` are independent of `livePhraseEcho`; the live selection must never be routed through `echoVerse`, and a reciprocal range that degenerates to the full destination line is permitted only when the source range is the full source line. `livePhraseEcho` clears on selection collapse, a range crossing a verse / line boundary or language, an anchor leaving the reader root, or a missing counterpart translation. No second native DOM `Selection` is created.

**Threading.** `selectionEcho={livePhraseEcho ?? undefined}` is passed to every bilingual render call site — the Latin column `TextLines`, the English column `TextLines`, and the interleaved `BilingualText` — so the counterpart phrase renders as `mark.selection-echo` in whichever layout is active. Coverage is exhaustive over the drag lifecycle: forward, reverse, expanding, contracting, partial-word boundary cuts, repeated source phrases, and both language directions; the `.selection-echo` style is the one already defined by BS.1.

**Duplicate interface.** `src/core/text/align.ts` keeps exactly one `interface PhraseAlignment` (the §9.1 normative declaration); the redundant duplicate declaration is removed. No signature changes.

**Verification is fully automated and idempotent (no manual dependency).** A focused source-contract test, `tests/bibleEchoContract.test.ts`, reads `src/core/text/align.ts` and `src/ui/BibleView.tsx` as text and **fails** if any of these regress: more than one `interface PhraseAlignment` (or `interface PhraseSelectionInput`) survives; `BibleView` does not import `SelectionEcho`; `livePhraseEcho` is not `SelectionEcho | null`; the `alignPhrase(...)` result's `.dstStart` / `.dstEnd` are not referenced (discarded); the reciprocal destination range is routed only through `echoVerse`; or `selectionEcho={livePhraseEcho` is absent from any bilingual render pane (Latin column, English column, interleaved). The same test also exercises `alignPhrase` behaviorally with a stub `EchoDb` for Latin→English and English→Latin over forward / reverse endpoints, repeated source phrases, one-character and partial-word boundary expansion and contraction, and asserts every returned `dstStart` / `dstEnd` lies inside `dstLine` and round-trips to the reported destination substring, with a full source line mapping to the full destination line but a sub-phrase never returning the whole line. BS.1 and BS.1R cannot be marked ✅ (and BS.1R's existing `[X]` cannot advance to ✅) until BS.1R2 is `[X]` / ✅ and every Verify / Accept command exits 0. The fresh-verifier browser protocol of §10.4 remains optional confirmation, not an Accept gate.

### 9.9 Release-state strict real-CLI acceptance (BT.2R2)

The §9.7 BT.2R contract (plain-ESM executable, JSDoc `ReleaseState`,
`expandHomePath`, nonmutating `--help`, real-CLI-spawned tests) is necessary but
not sufficient. Fresh Phase verification (2026-07-15) shows the shipped BT.2R
test fails a forced strict `tsc` with **76 errors**, `main` is exported but
**never called** on any path, the Fresh/Stage test cases are **literal
stand-ins** that reimplement lock/stage behaviour instead of importing or
spawning production code, **no test proves** two real CLI invocations consume
one stamp and run each stage exactly once, and `release.lock` is **not
gitignored** (the tool writes a tracked file). BT.2R2 is the mandatory
acceptance gate: BT.2 (`[X]`) and BT.2R (`[X]`) cannot receive ✅ until it lands.

**Declaration strategy — exact typed exports for the actual production module.**
`scripts/release-state.d.mts` is the exact, hand-authored TypeScript declaration
companion to `scripts/release-state.mjs`: TypeScript resolves the `.mjs`
import's types from this sibling `.d.mts` (same-basename declaration pairing,
resolvable under **both** the project's `moduleResolution: bundler` — the project
`tsc -b` / `npm run build` gate — and the forced `nodenext` strict gate; one symbol
set, one resolution story). Every public symbol carries **strict, explicit (non-inferred)
types** — no `any`, no implicit returns: the `ReleaseState` lock shape
`{ version: string; sourceHead: string; startedAt: string; completedStages: string[] }`,
`expandHomePath(value: string, home?: string): string`, `runReleaseStage(...)`
with explicit param/return types, the lock read/validate/write functions,
archive/restart, the unified `interface ReleaseDeps` (covers the stamp AND every stage; see below), and
`main(argv: readonly string[], deps?: ReleaseDeps): Promise<number>`. The `.mjs`
remains plain Node ESM (no TypeScript-only syntax) and is the single behaviour
source.

**Hermetic unified command runner — covers the stamp AND every stage.** `main`
never invokes the version stamp or any release stage directly. Every external
command — the one version **stamp** (`'stamp'`, the `npm run stamp` equivalent)
and every named release **stage** (`'test'`, `'web'`, `'linux'`, `'windows'`,
`'android-debug'`, `'android-release'`, `'symbols'`, `'collect'`) — is funneled
through a single injected/env-selected runner `runCommand(name)`. `main` resolves
it as `deps?.runCommand` when injected, otherwise from the environment (an
env-selected selector whose default maps the name to the real `build-release.sh`
command — `'stamp'` to the stamp recipe, a stage name to `runReleaseStage`).
Because the stamp and every stage share this one surface, a fresh `main` invoked
with an injected stub `runCommand` executes **no** real `npm run stamp` and **no**
real platform build/collect — the hermetic invariant is total, not partial. The
whole CLI surface — fresh, interrupted, resumed, mismatched, corrupt, `--restart`,
completed/archive, and `--help`/`-h` (nonmutating) — is reachable through this one
runner. The `isMain` guard keeps import side-effect-free.

**Deterministic fixture protocol.** Tests never touch the working tree. A fixture
directory owns its own `release.lock`, outbox, and a `run-command.log`. The
spawned CLI is pointed at it through two stable env selectors read from
`deps.env` / `process.env`: `RELEASE_STATE_FIXTURE=<dir>` (lock, outbox, and log
paths all live under it) and `RELEASE_STATE_RUNNER=stub` (selects the hermetic
in-process stub; the real `build-release.sh` default otherwise). The stub runner
appends each `runCommand(name)` invocation to `<fixtureDir>/run-command.log`, so
after a spawn the test reads one deterministic ordered log — no wall-clock, and
no real subprocess beyond `node scripts/release-state.mjs`. The import-and-call
mode observes the same calls directly through the injected `deps.runCommand` spy.

**Two exercising modes, no literal stand-ins.** The test never reimplements
lock/stage logic: (1) it **imports and calls the production `main`** directly
with an injected stub `runCommand` spy for unit cases over every branch (fresh,
interrupted, resumed, mismatched, corrupt, `--restart`, completed/archive,
`--help`); (2) it **spawns the real CLI** (`node scripts/release-state.mjs`)
against a hermetic fixture with `RELEASE_STATE_RUNNER=stub` and
`RELEASE_STATE_FIXTURE=<dir>` for the same paths.

**Two-call invocation semantics (concrete).** One assertion spawns **two** real
CLI invocations against one shared fixture: call 1 runs fresh — one `'stamp'`
plus the leading stages, then is interrupted before completion by a stub that
exits non-zero on a chosen stage; call 2 resumes the same lock — no `'stamp'`,
the remaining stages. The test reads `<fixtureDir>/run-command.log` after both
spawns and asserts the concatenated log lists the token `'stamp'` exactly once
and each stage name exactly once, in canonical stage order: one stub stamp across
two real calls and every stage run exactly once (resume one-stamp/two-call
idempotency). No real platform build, no real `npm run stamp`, no real collect.

**Byte-identical nonmutation on failure.** A corrupt or version-mismatched lock
causes fail-closed behaviour and leaves the lock file byte-identical — never
overwritten, never moved. A test records the fixture lock bytes, runs the failing
path, and asserts they are unchanged.

**`release.lock` is gitignored.** `.gitignore` carries `release.lock`; the resume
lock is never tracked. `git check-ignore release.lock` exits 0.

**Verification is automated, manual-free, and idempotent, including a forced
strict `tsc`.** Every Verify/Accept clause is a repeatable shell command
depending on no human step, and the suite includes a forced strict type-check of
the test and declaration tree (compiling `tests/releaseState.test.ts` through
`scripts/release-state.d.mts` under `strict`) that exits 0 with zero errors — the
gate the 76 strict-`tsc` errors close on. No platform build and no real stamp run.

| Entity | Type | File:line | Role | Key signatures / fields |
|---|---|---|---|---|
| `scripts/release-state.d.mts` | TS declaration | `scripts/release-state.d.mts:1` | exact, hand-authored typed companion to the `.mjs` production module; strict non-inferred declarations resolved under **both** `bundler` (project `tsc -b`) and `nodenext` (forced strict gate) | declares `ReleaseState`, `expandHomePath`, `runReleaseStage`, lock read/validate/write, archive/restart, `ReleaseDeps`, `runCommand`, `main` |
| `ReleaseDeps` | interface | `scripts/release-state.d.mts` | **unified** hermetic command runner covering the one **stamp** AND every named stage, injected into `main` | `{ runCommand?: (name: string) => Promise<number \| void>; env?: Record<string, string \| undefined>; cwd?: string; fixtureDir?: string }` |
| `main` | fn | `scripts/release-state.mjs` | single entry over every path; `isMain` guard; imported-and-called by tests AND spawned as the real CLI; every external command (stamp + stages) funnels through `ReleaseDeps.runCommand` or its env-selected default | `main(argv: readonly string[], deps?: ReleaseDeps): Promise<number>` |
| fixture selectors | env contract | `scripts/release-state.mjs` + `tests/releaseState.test.ts` | deterministic, working-tree-free hermetic harness | `RELEASE_STATE_FIXTURE=<dir>` (lock/outbox/log root), `RELEASE_STATE_RUNNER=stub` (in-process stub logging each `runCommand` to `<fixtureDir>/run-command.log`); default = real `build-release.sh` |
| `release.lock` ignore | config | `.gitignore` | the resume lock is never tracked | `git check-ignore release.lock` exits 0 |

BT.2 and BT.2R remain non-✅ until BT.2R2 is `[X]`/✅ and every Verify/Accept
command exits 0.

### 9.10 Release-state controlled interrupt/resume (BT.2R3 — mandatory correction)

The §9.9 BT.2R2 contract (declaration-typed surface, hermetic unified runner,
real-CLI-spawned tests, byte-identical nonmutation, gitignored lock) is
necessary but not sufficient. Fresh Phase verification (2026-07-15) shows the
shipped BT.2R2 stub `runCommand` returns `0` unconditionally in the
`RELEASE_STATE_RUNNER=stub` + `RELEASE_STATE_FIXTURE` branch — there is no
mechanism by which a stage can fail under the stub, so no interruption can be
produced. The committed "two-call interrupt/resume" test spawns exactly one
successful CLI invocation (`code === 0`), sets an `INTERRUPT_AT` environment
variable that no production code reads, and records its own admission in
comments ("The stub mode doesn't actually interrupt"; "we simulate this by…"):
there is no second spawn, no nonzero exit, and no production-written partial
lock. The resume idempotency §9.9 claims to prove is therefore unproven — no
test demonstrates that a real production-written partial `release.lock` survives
a real nonzero interruption and is resumed without re-stamping. BT.2R3 is the
mandatory correction: it adds a deterministic, production-owned
controlled-interrupt protocol to the stub runner and a committed two-real-spawn
test that proves one stamp and every stage exactly once across two actual CLI
processes. BT.2 (`[X]`), BT.2R (`[X]`), and BT.2R2 (`[X]`) cannot receive ✅
until BT.2R3 is `[X]`/✅.

**Scope — strictly hermetic; normal production unchanged.** The interrupt
protocol is honoured exclusively inside the existing `isStub && fixtureDir`
branch of `runCommand` (`scripts/release-state.mjs:208`). It is selected by one
new environment selector read from `deps.env` / `process.env`:
`RELEASE_STATE_INTERRUPT_AT=<canonical-stage>`. The selector is ignored entirely
unless `RELEASE_STATE_RUNNER=stub` and a valid `RELEASE_STATE_FIXTURE=<dir>` are
both set; with neither (the real `build-release.sh` default) the selector has no
effect and normal production release behaviour is byte-identical to before. If
the selector is set inside stub+fixture mode but its value is not one of the
eight canonical `STAGE_ORDER` members, production fails closed before any command
runs.

**One-shot receipt state.** A fourth artifact joins the fixture directory:
alongside `release.lock` and `run-command.log`, production owns
`interrupt-receipt.json` (`INTERRUPT_RECEIPT_FILENAME`). The receipt is the
single source of truth that the configured target has already been
interrupted-and-logged; it is written by production, never by the test. Its
shape is the strict interface
`InterruptReceipt { target: string; consumed: true; writtenAt: string }`, where
`target` is the canonical stage equal to the `RELEASE_STATE_INTERRUPT_AT` value,
`consumed` is the literal `true` marker, and `writtenAt` is the ISO 8601
timestamp production stamped at write time.

**Deterministic interrupt semantics (first reach of the target).** Inside the
stub branch, when `name === RELEASE_STATE_INTERRUPT_AT` and no valid receipt
exists (`readInterruptReceipt(fixtureDir)` returns `null`), production (i)
appends `${name}\n` to the shared `run-command.log` — the command genuinely
executed, (ii) atomically writes `interrupt-receipt.json` via
`writeInterruptReceipt(name, fixtureDir)` (temp-file + `renameSync`, mirroring
`writeLock` at `:141`), and (iii) returns the named nonzero constant
`INTERRUPT_EXIT_CODE` (`70`). `runReleaseStage` (`:298`) observes the nonzero
return and throws before `markStageComplete` (`:152`) runs, so the target is NOT
appended to `release.lock.completedStages`; `main`'s rejection propagates to the
`isMain` `.catch` handler (`:514`) and the process exits nonzero. End state of
call 1: process exit nonzero; `release.lock.completedStages` contains exactly
the stages that completed before the target; `run-command.log` ends with the
target line; `interrupt-receipt.json` exists and is valid.

**Deterministic resume semantics (second reach of the target).** Call 2 is
spawned against the SAME fixture with the SAME env (`RELEASE_STATE_RUNNER=stub`,
`RELEASE_STATE_FIXTURE`, `RELEASE_STATE_INTERRUPT_AT`) and the UNTOUCHED
production-written lock and receipt; it does not stamp (the lock validates and
resumes). Because the target was the stage at which call 1 was interrupted, it
is the first member of `pendingStages`, so it is the first `runCommand`
invocation of call 2. When `name === RELEASE_STATE_INTERRUPT_AT` and a valid
receipt exists with `receipt.target === RELEASE_STATE_INTERRUPT_AT`, production
recognises the consumed receipt, returns `0` for that already-logged target
WITHOUT appending to `run-command.log` a second time, and `runReleaseStage`
marks the target complete and `main` continues the later stages. The receipt is
one-shot and target-specific: it is consumed exactly once and only matches its
own target.

**Combined invariant across exactly two spawned CLI processes.** After call 1
(nonzero exit) and call 2 (zero exit) against one shared fixture — with no
manual lock creation/editing, no log reset, no second fixture, and no test-only
reimplementation — the single shared `run-command.log` reads exactly `stamp`,
then every canonical stage in `STAGE_ORDER` order: `stamp` once and each
canonical stage exactly once total, and the archived lock records all eight
stages complete.

**Explicit failure semantics (fail closed, no lock mutation).** A corrupt
receipt (file present but invalid JSON, or structurally not `InterruptReceipt`)
or a mismatched receipt (`receipt.target !== RELEASE_STATE_INTERRUPT_AT`) causes
production to return the named nonzero `RECEIPT_MISMATCH_EXIT_CODE` (`71`) at the
moment the target is first reached in the run; because the target is the first
pending stage on a proper resume, `markStageComplete` has not yet run, so
`release.lock` is left byte-identical and `interrupt-receipt.json` is left
byte-identical. An invalid `RELEASE_STATE_INTERRUPT_AT` value (not a canonical
stage) fails closed with the same `RECEIPT_MISMATCH_EXIT_CODE` on the first
`runCommand` invocation, before any stamp or stage. The existing
corrupt/version/`sourceHead` lock byte-identical failure paths (§9.9) and the
nonmutating `--help`/`-h` path remain binding and unchanged.

**Declaration surface — strict typed additions.** `scripts/release-state.d.mts`
preserves every existing declaration and gains strict, explicit (non-inferred)
declarations for the new entities: the `InterruptReceipt` interface, the
`INTERRUPT_RECEIPT_FILENAME` / `INTERRUPT_EXIT_CODE` / `RECEIPT_MISMATCH_EXIT_CODE`
constants, the `getReceiptPath` / `readInterruptReceipt` / `writeInterruptReceipt`
function signatures, and documentation of the `RELEASE_STATE_INTERRUPT_AT` env
selector on `ReleaseDeps.env`. The `.mjs` remains plain Node ESM and the single
behaviour source. The forced strict `tsc` gate (§9.9) compiles the updated
declaration tree and `tests/releaseState.test.ts` to zero errors.

**Committed test — exactly two real spawns, no stand-ins.** The shipped fake
"two-call interrupt/resume" test (which spawns once, asserts `code === 0`, and
describes resume in comments) is deleted. Its replacement spawns two real
`node scripts/release-state.mjs` processes against one shared fixture: call 1
sets `RELEASE_STATE_RUNNER=stub`, `RELEASE_STATE_FIXTURE`, and
`RELEASE_STATE_INTERRUPT_AT=linux` and asserts a nonzero process exit plus a
production-written partial lock whose `completedStages` ends before `linux` and a
production-written `interrupt-receipt.json`; call 2 uses the same
env/fixture/lock/receipt and asserts a zero exit. After both spawns, the test
asserts receipt continuity (the same file, unchanged by call 2) and that the
single shared `run-command.log` is exactly
`['stamp','test','web','linux','windows','android-debug','android-release','symbols','collect']`
— `stamp` once, every canonical stage exactly once, in order. Two further
real-spawn tests assert the corrupt-receipt and mismatched-receipt fail-closed
paths leave `release.lock` byte-identical. No preseeded/manual lock mutation, no
log reset, no second fixture, no literal stand-in, no custom test-only
reimplementation.

| Entity | Type | File:line | Role | Key signatures / fields |
|---|---|---|---|---|
| `RELEASE_STATE_INTERRUPT_AT` | env selector | `scripts/release-state.mjs` (`runCommand` stub branch, `:208`) | selects the canonical target stage at which the hermetic stub interrupts; honoured ONLY when `RELEASE_STATE_RUNNER=stub` + `RELEASE_STATE_FIXTURE` are set; ignored in real `build-release.sh` mode | read from `deps.env` / `process.env`; value must be a member of `STAGE_ORDER`; default unset |
| `InterruptReceipt` | interface | `scripts/release-state.d.mts` (new) + `scripts/release-state.mjs` (JSDoc `@typedef`) | the one-shot consumed-receipt shape written by production | `{ target: string; consumed: true; writtenAt: string }` |
| `INTERRUPT_RECEIPT_FILENAME` | const | `scripts/release-state.mjs` (new, near `STAGE_ORDER` `:186`) + `.d.mts` | the receipt filename inside the fixture dir | `'interrupt-receipt.json'` |
| `INTERRUPT_EXIT_CODE` | const | `scripts/release-state.mjs` (new) + `.d.mts` | named nonzero code returned on first reach of the target (controlled interrupt) | `70` |
| `RECEIPT_MISMATCH_EXIT_CODE` | const | `scripts/release-state.mjs` (new) + `.d.mts` | named nonzero code for corrupt/mismatched receipt or invalid target (fail closed) | `71` |
| `getReceiptPath` | fn | `scripts/release-state.mjs` (new) + `.d.mts` | resolves the receipt path inside the fixture | `(fixtureDir: string): string` |
| `readInterruptReceipt` | fn | `scripts/release-state.mjs` (new) + `.d.mts` | reads + validates the receipt; `null` if absent; throws on corrupt | `(fixtureDir: string): InterruptReceipt \| null` |
| `writeInterruptReceipt` | fn | `scripts/release-state.mjs` (new) + `.d.mts` | atomically writes the consumed receipt (temp + `renameSync`) | `(target: string, fixtureDir: string): void` |
| `runCommand` (stub branch) | fn | `scripts/release-state.mjs:196` (stub branch `:208–215` extended) | gains the controlled-interrupt protocol inside `isStub && fixtureDir`; real-`execSync` and injected-`deps.runCommand` branches unchanged | `runCommand(name: string, deps?: ReleaseDeps, root?: string): Promise<number>` (signature unchanged) |
| two-spawn test | test | `tests/releaseState.test.ts` (replaces `:676–714`) | proves one stamp + each stage once across two real CLI spawns; corrupt + mismatched receipt fail-closed | `describe('BT.2R3 controlled interrupt/resume (two real CLI spawns)')`; its `'two real CLI spawns prove controlled interrupt then resume (one stamp, each stage once)'`, `'corrupt interrupt receipt fails closed without mutating the lock'`, `'mismatched interrupt receipt fails closed without mutating the lock'` |

BT.2, BT.2R, and BT.2R2 remain non-✅ until BT.2R3 is `[X]`/✅, every
Verify/Accept command exits 0, and a fresh independent (GLM-5.2) replay of the
exact gates semantically confirms production is the sole behaviour source.

**Attestation (2026-07-14, fourth re-attestation).** Amended per operator direction (this session): §7.7 presentation & meaning plane added (v0.5, labelled P-T in the entity table) — `sanctissimissa` theme family (7th family; decision 13 + open question 6 amended; text-role tokens `--rubric`/`--dialogue-p`/`--dialogue-s` with render-level `dialogueClass`), interleaved bilingual mode (`BilingualText` extraction, selection-range echo), similarity UX (clause focus `bestClause`, `SimilarityGlyph`, `IMAGERY_CONCEPTS`), Scripture Atlas (imagery/scenario + Gospel-parallels navigation, `PERICOPES` spine), generalized interpretive layer (`ingest-commentary.mjs`, `COMMENTS_ON` edges; Haydock + Catena Aurea this wave, 13-source PD roadmap), and the journal sidecar workspace (`JournalSidecar`/`ConnectionsPanel`, capture + highlight-both-panes context actions, destinations → exposure/selectors). Open question 8 amended with v0.5 shared-file ownership; open question 9 added (parallels data source).

**Historical attestation, superseded as a current-status claim on 2026-09-18.**
Earlier revisions described this document as a complete, stub-free production
snapshot. The current audit finds pending providers, storage contracts and
knowledge/commerce integrations. Historical CodeGraph verification and planned
entity rows remain provenance; they do not attest the present release. Current
source and verification boundaries are recorded at the top and in §7.8.7.

## 10. Bible-reader workspace and navigation correction wave (2026-07-14)

The annotated source is
`DOCS/BibleReaderProblems-Overlap-ResizableBar-14jul2026-22h22.png`.
This wave follows BS.1–BS.3. It corrects interaction geometry and navigation,
then makes the already-exposed theme registry visually truthful. CodeGraph does
not index CSS; the targeted `src/styles.css` selector read used for this design
pass is the recorded I-1 escalation gap, not a survey-style source read.

### 10.1 Product-design pass

**Subject and single job.** The surface is a contemplative bilingual Catholic
Bible reader. Its job is to keep the verse under study visible while related
language, Scripture, commentary, journal, and homily tools remain reachable.

**Layout.** Desktop uses a quiet three-part reading desk. The inspector width is
a user preference; the divider is a real keyboard/pointer control. Narrow
screens keep one reading column and present the inspector as a dismissible
overlay without making any reading action unavailable.

```text
┌──────────── rail ────────────┬──────────── reading desk ─────────────┬╫┬──── inspector ────┐
│ Scripture                    │ Latin                  English         │╫│ Similar passages   │
│ Journal                      │          ┌ callout above/below ┐       │╫│ ▾ Matthew           │
│ Homily Writer                │ verse    └─────────────────────┘       │╫│   ▾ chapter 5       │
│                              │                                        │╫│      verse 13       │
│ Settings · Help/About        │                                        │╫│ ▸ John              │
│ date / feast                 │                                        │╫│ ▸ Further material  │
└──────────────────────────────┴────────────────────────────────────────┴╫┴─────────────────────┘
```

The callout measures its rendered box and the active word/line anchor. It chooses
above or below with a 12px exclusion gap, clamps horizontally and vertically,
and never covers the anchor rectangle. Book/chapter/verse grouping is a view over
the complete result set: theme-first remains the default and every tail result
remains available in both views.

**Theme design.** Every registered family must define the full semantic token
contract; a selector name alone is not a theme. `skeuomorphic` uses layered
weft/warp gradients, a lightly piped edge, and a shallow inward tension shadow
on bilingual cards—recognizably tented fabric without photographic texture.
`hello-word-glow` is the deliberately modern family: Midnight Nave `#07111f`,
Chapel Blue `#0b1f3a`, Luminous Cyan `#63e6ff`, Marian Violet `#8b7cff`, Warm
Ivory `#f3ebd8`, and Rubric Coral `#ff6b72`. Its single signature is a slow,
soft subway-line/card-edge luminance pulse; `prefers-reduced-motion: reduce`
removes it. Existing text roles keep the app's serif reading voice and utility
sans is confined to controls/metadata.

**Navigation.** Journal and Homily Writer are distinct full workspaces over the
same `SidecarDb`; there is no duplicated store. Theme controls move into a full
Settings workspace. Help/About becomes a routed, full-size reading section with
room for an operator-authored origin story, purpose, acknowledgements, corpus,
privacy, version, and links; the old 440px modal is removed.

### 10.2 Binding entity table (CHECKLIST stanza B-X)

| Entity | Type | File:line | Role | Key signatures / fields |
|---|---|---|---|---|
| `FloatingCalloutPlacement` / `placeFloatingCallout` | type/fn | `src/core/ui/calloutPlacement.ts:1` | choose an above/below, viewport-clamped box that excludes the active word/line rectangle | `{ left:number; top:number; side:'above'\|'below' }`; `placeFloatingCallout(anchor:DOMRectLike, box:Size, viewport:Size, gap?:number): FloatingCalloutPlacement` |
| `placementsEqual` / `reconcileCallout` | fn | `src/core/ui/calloutPlacement.ts` | **BX.1R.** pure idempotent placement reconciler that terminates the live callout measurement effect | `placementsEqual(a, b): boolean` over `left`\|`top`\|`side`; `reconcileCallout<C extends { anchor:DOMRectLike; placement?:FloatingCalloutPlacement }>(prev:C, anchor:DOMRectLike, placement:FloatingCalloutPlacement): C` — returns the exact `prev` reference when placement and anchor are unchanged, else `{ ...prev, anchor, placement }` |
| `BibleWordCallout` | comp | `src/ui/BibleView.tsx:81` | measure `.xlate-callout`, anchor it to the word/verse line, and recompute on activation/resize without obscuring the referenced line; **BX.1R:** placement update is reference-idempotent and the anchor is re-measured live | state `{ anchor:DOMRectLike; echo:WordEchoResult; placement?:FloatingCalloutPlacement }`; `calloutElRef` on `.xlate-callout`, `anchorElRef` on the active source element; one `useLayoutEffect` keyed on the **stable echo identity `callout?.echo`** (NOT `[callout]`) that re-measures the box and a fresh `anchorElRef.current.getBoundingClientRect()` and writes `setCallout(prev => prev ? reconcileCallout(prev, anchor, placement) : null)`; one resize listener keyed on `callout?.echo` doing the same fresh re-measure and `setCallout(null)` when the source element is gone |
| `InspectorWidth` / `clampInspectorWidth` | type/fn | `src/core/ui/inspectorLayout.ts:1` | finite persisted desktop panel width | `type InspectorWidth = number`; `clampInspectorWidth(value, viewportWidth): number` with 280px minimum and `min(720px, 60vw)` maximum |
| `ResizableInspectorLayout` | comp | `src/ui/ResizableInspectorLayout.tsx:1` | single/split workspace with pointer + keyboard separator and sidecar-backed `layout.inspectorWidth` preference | props `{ main:ReactNode; inspector:ReactNode|null; settings:SettingsStore|null }`; separator has `role="separator"`, `aria-orientation="vertical"`, Arrow/Home/End handling |
| `ThemeTokenContract` | contract | `src/core/theme/themes.ts:7` + `src/styles.css` | every `ThemeFamily` supplies surface, ink, card, border, rail, pane, shadow and text-role tokens plus an intentional component idiom | add `'hello-word-glow'`; retain all existing stable IDs |
| `SettingsView` | comp | `src/ui/SettingsView.tsx:1` | six-tab workspace (Appearance, Missal, Account, Library, Journal, Sync) in which **every tab presents real, wired controls or real state — a static descriptive-text tab is a defect** (operator 2026-09-16: placeholder Settings tabs are a release blocker; check before every train): Missal = `mass.form` (lecta/cantata/sollemnis) + `mass.roleLens` controls (the same keys `TrayPanel` consumes); Journal = `mode` (priest/laity — consumed by `JournalView`) + editor defaults; Sync = working sidecar snapshot export/import; Account = live gate/entitlement state with a restore affordance that is honest about billing configuration; Library = real attached-source/module state until the LS library surface lands | props `{ sidecar:SettingsStore|null }` |
| `ResultGroupingMode` / `organizeResultsByCanon` | type/fn | `src/core/text/resultHierarchy.ts:1` | lossless alternative ordering for Bible results | `'themes'\|'biblical-order'`; returns ordered `CanonicalBookGroup[]` with chapter/verse children and one non-Bible group |
| `ResultGroupingToolbar` / `CanonicalResultTree` | comps | `src/ui/MeaningPanel.tsx:169` | switch theme-first vs foldable Book→chapter→verse navigation without deleting nuclei or tail items | props receive the one `NucleatedSimilaritySet`; `<details>` groups retain stable hit keys |
| `View` / `PRIMARY_NAV` / `UTILITY_NAV` | type/constants | `src/App.tsx:24` | distinct `journal`, `homily`, `settings`, and `about` routes; utility destinations stay near the date card | `View` adds `'homily'\|'settings'\|'about'`; remove `journalTab` and `aboutOpen` |
| `AboutContent` / `ABOUT_CONTENT` | interface/data | `src/content/about.ts:1` | operator-editable origin-story and product-information source without layout code changes | `{ originStory:string[]; purpose:string[]; acknowledgements:string[]; privacy:string[] }` plus existing version/link data in view |
| `AboutView` | comp | `src/ui/AboutView.tsx:1` | full-size Help/About reading workspace, responsive and scrollable | props `{ versionInfo; links; content:AboutContent }` |

### 10.3 Ordering and ownership

BX.1, BX.2, and BX.3 are independent worktree cohorts. BX.4 begins only after
BS.3 lands because it reorganizes the shared bilingual result renderer. BX.2
owns the first `src/App.tsx` layout edit; BX.5 begins after BX.2 and BX.3, then
becomes the serialized final `src/App.tsx` navigation owner because Settings
owns `ThemePicker`. CSS merges keep one labelled block per task.

### 10.4 Fresh-verifier browser protocol (not a CHECKLIST Accept clause)

A fresh GLM-5.2 seat exercises the production web/native surface at desktop and
narrow widths. It proves: callout never intersects the referenced line at top,
middle, or bottom of viewport; separator pointer drag and keyboard arrows persist
after reload; all eight theme families visibly differ; skeuomorphic cards show
tented fabric edges; `hello-word-glow` glows softly and stops under reduced
motion; theme/canonical result views contain identical hit IDs; Book and chapter
folds navigate; Journal and Homily Writer open distinct workspaces with the same
typographic system; Settings owns themes; Help/About is a full routed section
with long origin-story text and no modal size ceiling.

### 10.5 BibleView callout placement termination (BX.1R — mandatory correction)

Fresh independent GLM-5.2 verification at `54385c12` (2026-07-15) confirmed BX.1's
automated gates green (focused 13/13, full 250/250, `tsc`, web build) but found a
semantic runtime defect in the live word callout. `BibleWordCallout`'s measurement
`useLayoutEffect` depended on `[callout]` and unconditionally ran
`setCallout(prev => prev ? { ...prev, placement } : null)`; the spread always
allocates a new object, so the dependency changed on every render and the first
active callout looped until React threw "Maximum update depth exceeded". The
resize path also reused the hover-time `anchor` rectangle instead of re-measuring
the verse element after reflow. The pure `placeFloatingCallout`, the 8px viewport
inset, the above/below choice, the non-intersection guarantee and the side-aware
caret all passed and are unchanged by BX.1R.

**Normative state.** `BibleWordCallout` holds `callout: { anchor: DOMRectLike;
echo: WordEchoResult; placement?: FloatingCalloutPlacement } | null`. The
measurement `useLayoutEffect` is keyed on the **stable echo identity**
`callout?.echo` — never on the whole `callout` object. Because a placement-only
update spreads `prev` and preserves the `echo` reference, `callout?.echo` is
unchanged across such an update, so the effect runs once per active word and
terminates. The updater is `setCallout(prev => prev ? reconcileCallout(prev,
anchor, placement) : null)`, where `reconcileCallout` returns the exact `prev`
reference whenever the freshly measured `placement` (`left` / `top` / `side`) and
the freshly measured `anchor` are equal to the stored values; otherwise it returns
a new object. The measurement effect and a resize listener (both keyed on
`callout?.echo`) re-measure the anchor live from `anchorElRef.current` (the active
word/verse source element) via `getBoundingClientRect()`; if that element is
`null`/detached they call `setCallout(null)` and clear the callout safely. No path
reads a stored hover-time anchor rectangle for placement.

**Verification is fully automated and idempotent (no manual dependency).** A
focused regression gate, `tests/calloutTermination.test.ts`, proves: (1)
behaviorally, `reconcileCallout` returns the identical reference for unchanged
inputs and a distinct reference when either the anchor or the placement changes,
and `placementsEqual` is reflexive, symmetric, and field-discriminating; (2) as a
source contract over `src/ui/BibleView.tsx`, the measurement effect's dependency is
the echo identity and NOT `[callout]`, the updater references `reconcileCallout`
(the unconditional `{ ...prev, placement }` spread fails), the resize path measures
`anchorElRef.current` live, and a detached source clears the callout; (3) a
termination harness shows the updater reaches a fixed point in a single state
mutation. The gate FAILS against the pre-BX.1R source and PASSES after. BX.1 cannot
be marked ✅ until BX.1R is `[X]`/✅ and every Verify/Accept command exits 0. The
§10.4 fresh-verifier browser protocol remains optional confirmation, not an Accept
gate.
— Authored and attested by Claude Fable 5 (`claude-fable-5`, Claude Code session, operator-directed architect pass) · 2026-07-14
— Authored and attested by GLM-5.2 (`zai-coding-plan/glm-5.2`, opencode architect/plan seat, base `7595f625`, branch `architect/bx1r-1.17-20260715`) · 2026-07-15


---

## 10.1 v1.26 bug-wave amendments (2026-08-02)

Recorded here because each supersedes something stated earlier in this file.

**One reader, actually built (decision 12, now shipped).** Decision 12 called for
a single shared bilingual renderer and decision 410 rejected duplicating the
annotation/menu machinery. Neither held in the code: `ReaderView` owned the
interaction layer, `BibleView` carried a divergent copy, and `OfficeView` had a
private `OfficeText` with no interaction layer at all. `SectionReader` now
exists and all three views mount it. §9.8's BS.1R2 contract, previously written
against `BibleView.livePhraseEcho`, binds `SectionReader` — the single owner —
and the source-contract tests were retargeted accordingly.

**The phrase echo now fires in two-column mode.** `lineInfoAt` required
`data-lang`, which only the interleaved renderer stamps, so the exact-range echo
could never fire in columns. `langOf` falls back to the `.latin`/`.english` pane
wrapper.

**Scripture granularity.** A chapter is one line-parallel section (verse *n* =
line *n*-1) rather than per-verse blocks. The previous aggregation had already
removed the `data-verse`/`data-nodekey` elements that BibleView's own callout
and echo depended on, so those features were dead in scripture; alignment over
the joined text restores them and matches how the Mass works.

**One breakpoint, superseding the frozen three.** The frozen Stitch design
system (`LIBS/UI/STITCH/.../design-md.md` §4.1) specifies 640 / 860 / 1100, with
the rail collapsing at 860 and the reader at 1100. The operator superseded this
on 2026-08-02: the rail collapses at the same width the reader does, so the
shell changes register once. The stray 860/980/981 media queries converge onto
1100, and collapse is driven by `data-rail` so the hold-open can win.

**Subway map relevance (BUGS #9) — unresolved by design, not by oversight.** The
map must project the *active reader's* structure: parts of the Mass in the
missal, Books→Chapters in scripture, the hour's actual shape in the Office. All
three frozen Stitch map screens are Mass-only, and §7's screen table itself says
"SVG map of the Mass", so the design system has no coverage for the non-Mass
vocabularies. This needs design before code; it is not implemented in v1.26.

**Installers are pipeline artifacts.** See the `windows-msi` / `windows-msix`
rows above. The MSI and MSIX were never built by `build:release`; the `windows`
stage builds `--no-bundle`. Acceptance for these artifacts is installation —
install, launch, confirm the splash version and that the corpus loads, then
uninstall — never a successful build.


**Release-manifest change notes (2026-08-02).** `RELEASE_NOTES-v<version>.md`
was previously a hardcoded string describing "the v0.5 browser-verified wave",
reprinted verbatim by every subsequent release. It is now generated from
`DOCS/CHANGELOG.md`, and the same content reaches the JSON and XML manifests as
`change_notes` so the CC8 landing-page autopopulator can render per-release
highlights without a second source of truth. Top-level bullets under a version
heading become `highlights[]`; the whole section becomes `markdown`. The schema
identifier is unchanged because the field is purely additive.

---

## 11. UI-correctness & navigation architecture amendments (2026-08-14)

Operator-directed architect pass following a differential-diagnosis session
(evidence cited inline; all probes read-only). Binding for CHECKLIST stanza V.
**Δ** amends an existing row; **＋** is new. Status **✅** = landed and verified
2026-08-14; **P-V** = planned, target location normative. Per operator
instruction this pass is diagnosis + architecture only — no code beyond the two
✅ items that landed during the diagnosis session itself.

### 11.1 Diagnosis of record

**B1 — Office Lauds diverges from Divinum Officium (core correctness).**
Differential test, same day/feast/rubric on both engines (*In Vigilia
Assumptionis B.M.V. ~ II. classis*, Rubrics 1960, *Comm. S. Eusebii* ad Laudes
on both): reference Laudes = `{50, 142, 84, cant., 147}`, antiphons *Cor
contrítum / Propter nomen tuum / Deus tu convérsus / …*; ours = `{98, 142, 84,
215, 147}`, antiphons *Exaltáte / Éripe me / Benedixísti / …*. A read-only probe
of `office_psalm_schema` **exonerates the data**: `Day5/Laudes2` is row-for-row
the reference output and `Day5/Laudes1` is row-for-row ours. Root cause:
`OfficeEngine.psalmody`'s schema-hour selection (`engine.ts:374-381`) has **no
vigil rule** — a vigil is a penitential day whose Lauds take the ferial psalter
(`Laudes2`, Ps 50 Miserere) even in Time after Pentecost. Secondary defect in
the same block: the `isFeria` expression is precedence-broken
(`!winner || test(...) === false && rank <= 1.2` groups wrongly) and consumed as
`isFeria !== false`. Fix: `DayInfo.vigil` (decision 26) consulted by a rewritten
explicit predicate; fidelity locked by `scripts/diff-office.mjs` (decision 24).

**B2 — Subway stops don't jump to their own text.**
`ORDO_STATION_SECTION` (`massOrdo.ts:104-120`) maps station *pairs* to one
shared Ordo section (`iudica`+`confiteor`→`Incipit`, `kyrie`+`gloria`→`Kyrie`,
`lavabo`+`orate-fratres`→`Offertorium`, `praefatio`+`sanctus`→`Præfatio`,
`pater-noster`+`agnus-dei`→`Preparatio Communionis`,
`ite`+`ultimum-evangelium`→`Conclusio`), and `ReaderView` scrolls to the
section top only — clicking Confiteor lands on Iudica me. Every paired station
shares the defect. Fix: line-addressable station anchors (decision 25).

**B3 — Verse numbering.** ✅ psalm verses render as `<sup class="vnum">`
with the chapter shown once (`renderLine`'s `^(\d+):(\d+)\s` rule; verified on
Ps 98: heading "Psalmus 98" once, verses superscripted, no `NN:` repetition).
Remaining: Bible chapters join verses position-implied with no inline number
(`BibleView.tsx:172`) — prefix the join so the same rule fires — and sub-verse
letters (`142:11b`, `(12a)`) bypass the rule (regex demands whitespace after
the verse digit) — extend the pattern to `(\d+):(\d+)([a-z]?)`, dropping the
letter from display.

**B4 — Highlight marked every identical word.** ✅ landed: annotations anchor
by exact `{lang,line,start,end}` ranges (source + aligned counterpart) captured
at menu-open; content-string matching is demoted to sidecar-highlight +
rangeless-legacy fallback. Playwright proof: the word "Amen" occurs 15× in the
section text → exactly **1** `mark.ann`.

**B5 — No easy way to edit or remove highlights.** The store exposes
`addAnnotation`/`removeAnnotation` but no update; removal is reachable only via
the per-section `.ann-list`. Fix: `updateAnnotation` + inline mark popover +
the ＋ `AnnotationIndex` surface.

**B6 — Rail "pin" does the opposite of pinning.** `railPinned` renders 📌 only
when already pinned and clicking it **collapses**; the only path *to* pinned is
collapse-then-re-expand. Fix: pin (hold-open) and collapse become two distinct
controls.

### 11.2 Binding entity table (CHECKLIST stanza V)

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| ＋ `AnnotationRange` | interface | `src/core/annotations/store.ts:13` | ✅ | exact-passage anchor `{lang,line,start,end}`; same coordinate space as `SelectionEcho` | `{ lang: 'latin'\|'english'; line: number; start: number; end: number }` |
| Δ `Annotation` | interface | `src/core/annotations/store.ts:22` | ✅ | gains `range?: AnnotationRange` + `rangeAlt?: AnnotationRange`; `quote`/`quoteAlt` retained for the index and legacy fallback | `interface Annotation` |
| ＋ `updateAnnotation` | fn | `src/core/annotations/store.ts:77` | ✅ | edit note/color of an existing annotation — patches in place, anchor/quote/createdAt untouched | `(id: string, patch: Partial<Pick<Annotation,'note'\|'color'>>) => void` |
| Δ `renderLine` | fn | `src/ui/BilingualText.tsx:73` | ✅ / P-V | per-line renderer: dialogue-voice span; **verse-number superscript rule** (`vnum` at `:89` — P-V extends to sub-verse letters); exact-range `marks`; legacy content-quote fallback; `shift` keeps annotation ranges aligned through prefix strips | `(line, quotes, lineKey, ranges?) => (string\|ReactElement)[]` |
| Δ `TextLines` / `BilingualText` | comps | `src/ui/BilingualText.tsx:155` | ✅ | accept `lang` + `marks` (exact-range annotation anchors, filtered per language/line) | `marks?: AnnotationRange[]` (`:172`, `:239`) |
| Δ `lineInfoAt` | fn | `src/ui/SectionReader.tsx:171` | ✅ | node → `{nodeKey, line, lang, char-offset}` resolver, extracted to module scope so the live echo and range capture share coordinates | `(root, node) => { nodeKey; idx; lang; start } \| null` |
| Δ `SectionReader.resolveSelectionRange` | fn | `src/ui/SectionReader.tsx:471` | ✅ | resolves the live selection to `{src, alt?}` exact ranges at menu-open (via `alignPhrase`); word-under-cursor and cross-line selections return null → legacy fallback | `() => { src: AnnotationRange; alt?: AnnotationRange } \| null` |
| ＋ `SectionReader` mark popover | UI | `src/ui/SectionReader.tsx` | P-V | tapping an existing `mark.ann` opens edit-note / change-color / remove (B5 inline layer) | handler on `mark.ann` |
| Δ `BibleView` chapter join | builder | `src/ui/BibleView.tsx:172` | ✅ | prefix `{chapter}:{n} ` per verse line so the `vnum` rule superscripts Bible verses (B3 remainder) | `sections` builder |
| Δ `DayInfo` | interface | `src/core/data/types.ts` | P-V | gains `vigil: boolean` — the single penitential source of truth the office engine consults (decision 26) | `interface DayInfo` |
| Δ `resolveDay` | fn | `src/core/data/liturgicalDay.ts` | P-V | populates `vigil` from the winner's rank/title | `(db, iso) => DayInfo` |
| Δ `OfficeEngine.psalmody` | method | `src/core/office/engine.ts:346` | P-V | schema-hour selection gains the vigil rule: `Laudes2 when (vigil \|\| penitential)`, else `Laudes1`; `isFeria` rewritten as an explicit precedence-safe predicate (B1) | `private () => OfficeEntry[]` |
| ＋ `scripts/diff-office.mjs` | Node script | `scripts/diff-office.mjs:1` | P-V | office-fidelity harness: generates an hour via our engine, diffs psalmody/antiphons against a divinumofficium dump for any date/hour; wired into `npm test` (decision 24) | `(date, hour) => DiffReport` |
| Δ `ORDO_STATION_SECTION` | const | `src/core/model/massOrdo.ts:104` | P-V | upgraded `Record<stationId, { section: string; line?: number }>` — paired stations get their own line anchor within the shared section (B2) | as stated |
| Δ `ReaderView` focus effect | effect | `src/ui/ReaderView.tsx:110` | P-V | scrolls to the station's anchor **and line** (deterministic `scrollTo`); totality test-enforced | effect on `focusSection` |
| Δ `stationForAnchor` | fn | `src/core/model/massOrdo.ts:193` | P-V | inverse anchor→station extended for line anchors | `(anchor) => string \| null` |
| ＋ `ScriptureMap` | comp | `src/ui/ScriptureMap.tsx:1` | ✅ | per-Book persistent chapter-stack map (decision 23): one chapter per box, alternating `--surface`/`--shade` boxes, per-chapter verse dropdown (jump-to-verse), superscript verse numbers; each box mounts `SectionReader` so all reading interactions carry through | `(props: { db; book; onOpenKey }) => JSX` |
| ＋ `OfficeHourMap` | comp | `src/ui/OfficeHourMap.tsx:1` | ✅ | part-stations within an hour (from `buildHour` entries) as a vertical station line in `office-rail`; click scrolls the office reader to the entry's anchor (decision 23) | `(props: { entries: OfficeEntry[]; onJump }) => JSX` |
| ＋ `AnnotationIndex` | comp | `src/ui/AnnotationIndex.tsx:1` | ✅ | rail 🔖 surface (operator directive 2026-08-16): `allAnnotations()` newest-first grouped by `nodeKey` (title via `＋CorpusDb.getNode`), inline note edit (`updateAnnotation`), 4-color cycle, confirm-remove, jump-to (`onOpenKey`); honest-absence empty state. Playwright-proven: both kinds listed, edit/color/remove persist, jump opens the reader with the `ANNOTATIONS` appendix heading | `(props: { db; onOpenKey }) => JSX` |
| ＋ `ConceptSearch` | comp | `src/ui/ConceptSearch.tsx:1` | P-V | universal fuzzy search omnibox (🔍 rail + ⌘K): description → closest concepts (`conceptsForText`/`sectionsByConcept`/`groupedConcordance`) + vector neighbours (`groupedSimilarToText`); concept-grouped results on the `MeaningPanel` pattern | `(props: { db; onOpenKey }) => JSX` |
| Δ `View` / `NAV` | type/const | `src/App.tsx:28` / `:31` | ✅ (annotations) / P-V (search) | rail gained `annotations` (🔖, after Missal Reader; strip suppressed on that view); the search entry remains P-V | `type View` |
| Δ rail pin/collapse | controls | `src/App.tsx:56-59` | P-V | pin (📌 toggles hold-open ↔ follow-viewport) and collapse (☰) become distinct controls; pin never collapses (B6) | state `railOverride` |

### 11.3 Architectural decisions

22. **Exact-range annotation anchoring (landed).** Highlights anchor by
    `{lang,line,start,end}`, never by content string; the live drag-echo and
    saved highlights share one coordinate space (`AnnotationRange` ≡
    `SelectionEcho`'s shape). Content-string matching survives only as the
    sidecar-highlight and rangeless-legacy fallback.

23. **Linear maps are DOM, not SVG — resolving §10.1's BUGS #9 open item.**
    The Mass map is topological SVG; Scripture chapters and Office parts are
    *ordered content*, so their maps are an alternating-box chapter stack
    (`ScriptureMap`) and a vertical station list (`OfficeHourMap`). One visual
    language — station-on-a-line — two render modes. The map projects the
    active reader's structure: Mass parts in the missal, Books→Chapters in
    scripture, the hour's actual shape in the Office.

24. **Office fidelity gate.** `scripts/diff-office.mjs` is a first-class
    regression harness: office generation must match Divinum Officium
    psalmody/antiphons for any date/hour; drift fails the build. This
    codifies the operator's "run generations on both" differential check that
    diagnosed B1.

25. **Station anchors are line-addressable.** Station→anchor carries
    `{section, line?}`; every `MASS_ORDO` station must resolve to a rendered
    anchor (test-enforced totality) and scroll to its own line within a shared
    section.

26. **Vigil days are penitential for the office.** `DayInfo.vigil` is the
    single source of truth; the engine's schema-hour predicate consults it —
    no season-list sniffing in the engine.

### 11.4 Content Provenance Ledger additions (INC-19)

| Surface | class | note |
|---|---|---|
| `ScriptureMap` text/numbers | `computed-fact` | real `db.getChapter` rows; verse numbers from line index |
| `OfficeHourMap` labels/incipits | `computed-fact` | real `buildHour` entries |
| `AnnotationIndex` quotes/notes | `authored-static` | user-authored |
| `AnnotationIndex` empty state | `authored-static` | honest absence, never sample prose |
| `ConceptSearch` results | `computed-fact` | graph/vector-derived; concept labels `authored-static` (curated) |
| rail labels (B6) | `authored-static` | static UI strings |

No surface carries generation-claiming copy; the forbidden INC-19 pattern is
absent by construction.

### 11.5 Supersessions

- §10.1 **"Subway map relevance (BUGS #9) — unresolved by design… needs design
  before code"** is **resolved** by decision 23 and the ＋ `ScriptureMap` /
  ＋ `OfficeHourMap` rows: the non-Mass map vocabularies are now designed and
  specified.
- § Data-layer row **`annotations store (legacy)`** is amended: the store is
  the active annotation plane (now range-anchored) until the accompaniment
  migration; it is not pending deletion, and `allAnnotations()` gains its
  first consumer in ＋ `AnnotationIndex`.

**Attestation (2026-08-14, fifth re-attestation).** Amended per operator
direction (architect pass, diagnosis + architecture only): §11 diagnosis of
record added with differential evidence (B1–B6); stanza-V entity rows added
(✅ items verified against the working tree 2026-08-14; P-V rows normative
targets); decisions 22–26 added; §10.1's BUGS #9 open item resolved by
decision 23; INC-19 ledger extended. No code beyond the two ✅ items landed
during the diagnosis session (B4 exact-range highlighting; B3a psalm verse
numbering), each verified end-to-end in the running app. Rubric re-formation
(`DOCS/TEST_RUBRIC.md`: office-fidelity D24 differential, station-anchor D25
totality, exact-range D22) is the next architect action before any stanza-V
CODE, per the architect→rubric→code rule.

---

## 11.6 Reader-unification landing and operator refinements (2026-08-16)

§11.2's reserved P-V reader rows landed 2026-08-16, then were refined by
operator direction the same day. Amendments binding on the entity table:

| Entity | Amendment (2026-08-16) | St |
|---|---|---|
| Δ `renderLine` | signature gains `opts?: { noVerseNum?: boolean }` — in the interleaved layout the pair shows the verse number ONCE (Latin, normative): the English half consumes its `{chapter}:{verse} ` prefix for annotation-coordinate parity but renders no `<sup>` | ✅ |
| Δ `TextLines` / `BilingualText` | line-parity zebra: every rendered line/pair carries `v-even`/`v-odd` by line index — interleaved PAIRS alternate dark/light (`--zebra-line`); column VERSES alternate across both language panes; the echo highlight always overrides the zebra | ✅ |
| Δ `BibleView` | the book view mounts `ScriptureMap` as the view ROOT (header rides the reader toolbar); the single-chapter reader keeps the prefixed join + parity container (chapter→chapter flips the shade) | ✅ |
| Δ `ScriptureMap` | landed shape: `props { db, book, psalms?, sidecar?, onAction, onCapture?, toolbar? }` — one `SectionReader` for the whole book, each chapter a `chapter-lite`/`chapter-shade` section, per-chapter verse `<select>` jumping to the verse line (verified: lands 149px in the band) | ✅ |
| Δ `OfficeHourMap` | **supersedes the §11.2 row's "vertical station line in office-rail"** — the module now exports `officePartsOf(entries): OfficePart[]` (the shared part derivation); the parts render as the MapStrip's office variant. The operator ruling: the office view must not show two identical maps — the strip is the hour's PARTS; the eight hours live in the rail's loop line alone | ✅ |
| Δ `MapStrip` | three view-true variants (decision 23): Mass stations (default) · office hour-PARTS (`officePartsOf(buildHour(db, day, officeHour))`, active part tracks the reading band, click scrolls) · scripture BOOKS across with a per-book chapter dropdown (`onBibleRef("Book/ch")` → App → `BibleView.focusRef`). Props gain `{ bibleBook?, onBibleRef?, activeOfficePart?, onOfficePart? }` | ✅ |
| Δ `OfficeView` | props gain `focusPart?: { anchor; nonce }` (strip part-jump → deterministic container scroll) and `onActivePart?: (anchor \| null) => void` (scroll-spy, IntersectionObserver band identical to the Mass reader's); the rail keeps the hour loop + hour-meta only | ✅ |
| Δ `SectionReader` | ＋ `snapSelectionToWords(sel)` (module scope, with a re-entrancy guard ref): every drag-selection edge expands to the nearest whole-word boundary within its text node (`NON_WORD = /[^\p{L}\p{M}'’]/u`) — the caret proceeds word-at-a-time, per operator directive. Verified live: a mid-word letter of *principio* selects the whole word | ✅ |
| Δ `.atlas-mode-switch` | themed segmented control (vellum pill, italic serif, accent underline on the active segment; all three modes — Canonical/Imagery/Parallels — visible), replacing browser-default buttons | ✅ |

Rubric rows for this wave: `DOCS/TEST_RUBRIC.md` § V-R (D22, D24, D25,
V-R1..V-R5), landed 2026-08-16 before the code, per the
architect→rubric→code rule.

**Attestation (2026-08-16, sixth re-attestation).** The rows above were
verified against the working tree via codegraph and against the running
dev application on 2026-08-16 (probes: 62 verse superscripts in Gen 1 with
the chapter in the title; 40-box Exodus stack alternating
`chapter-lite`/`chapter-shade`; verse-dropdown jump landing at 149px in
the reading band on the exact verse; the scripture strip listing 73 books
with a working chapter dropdown; 19 office part-stations with Oratio
click→active; one `sup.vnum` per interleaved pair (Latin); mid-word
selection snapping to the whole word; the mode switch rendering as the
themed pill). `npm test` 283/283 and `tsc -b` clean at commit `99669a55`.
CHECKLIST stanza V-R records the same ✅ items with this evidence. Rows
still marked P-V in §11.2 remain unlanded targets and are not claimed.
— Attested by Claude (claude-fable-5, Claude Code session), 2026-08-16.

### 11.7 Share-passage landing (2026-08-16, operator directive)

A shared passage opens a **standalone landing page**, not the raw app: the
excerpt as a souvenir plaque (large stylized serif, engraved panel), the
translation beneath, a small-caps attribution, a lead-in inviting the reader
in, the CTA that opens the app at the shared position, and the store badges.

| Entity | Type | File:line | St | Role | Key signatures / fields |
|---|---|---|---|---|---|
| ＋ `SharePayload` / `encodeShare` / `decodeShare` / `shareLandingHash` | type/fns | `src/core/share/shareLink.ts` | ✅ | `#/s/<base64url(JSON)>` codec; `dest` is the app hash the CTA opens | `{ quote; quoteAlt?; title?; source?; dest }` |
| Δ `parseHashRoute` | fn | `src/core/share/shareLink.ts` | ✅ | gains the `#/s/…` branch → `DeepLink { view: 'share', share }` | — |
| ＋ `ShareLanding` | comp | `src/ui/ShareLanding.tsx:1` | ✅ | the plaque page (renders INSTEAD of the shell; no corpus needed); CTA routes to `dest` and reboots the app on the deep link | props `{ payload: SharePayload; onOpenApp: () => void }` |
| ＋ `STORE_LINKS` | const | `src/ui/ShareLanding.tsx` | ✅ | Play/Microsoft listing URLs — **null until the listings exist (TC14)**; badges then render inert with an honest tooltip, never a fabricated link | `{ play: string \| null; microsoft: string \| null }` |
| Δ `SectionReader` selection menu | UI | `src/ui/SectionReader.tsx` | ✅ | gains "⛓ Share passage" — copies the LANDING url (quote + aligned alt + section title/source + current position as `dest`) | — |

Provenance (INC-19): plaque text + attribution = `computed-fact`; the
lead-in, CTA label, badges, and footer = `authored-static`. No
generation-claiming copy. Rubric rows `DOCS/TEST_RUBRIC.md` § V-S.

**Verified 2026-08-16** (dev app, Playwright): fresh load of a `#/s/…` URL
renders the landing (plaque "In principio creavit Deus caelum et terram." +
English + attribution; shell suppressed); the CTA opens the app at
`#/verse/Gen/1/1` with Genesis 1 and the shared verse rendered; badges render
inert (pending). `tsc -b` clean, 283/283 at the commit landing this section.
The "Share passage" menu item uses the same verified codec + landing.

---

## 12. Bilingual rubric preservation in narrow readers (v1.38.03717)

**Incident UUID:** `urn:uuid:6a39f30e-ee25-46b2-9afa-a621ea6dc87c`

**Incident record:**
`DOCS/standroidsmissal-v1.38.03717-bilingual-rubric-loss-incident.md`

**Historical pre-fork repository identity (v1.38 incident):** Forgejo authority
`https://forgejo.robin.mba/rcheung/StAndroidsMissal.git`; GitHub code mirror
`https://github.com/rebots-online/StAndroidsMissal` (repository name includes
the plural possessive stem `StAndroids`; do not substitute
`rebots-online/StAndroidMissal`). These identify the frozen predecessor and
incident evidence, not the active SanctissiMissa remotes.

### 12.1 Diagnosis of record

`BilingualText`'s interleaved path classified every leading-`!` display line
as a control, scripture reference, or rubric. When both sides were classified,
the English branch returned `null` solely because `laKind` was truthy. It did
not compare content and therefore treated translated rubrics as duplicates.
The corpus was exonerated: the paired English Ordo rubric exists and the column
layout renders it. The defect is presentation-only and activates at the
`useNarrow(1100)` interleaved breakpoint.

### 12.2 Binding invariant and entities

**Invariant BR-1 — distinct paired display lines survive.** A leading `!` is
markup, not evidence of semantic duplication. Specials controls remain
suppressed. A paired English scripture reference or rubric renders whenever
its normalized visible body differs from the Latin body. Only byte-semantic
duplicates after Unicode normalization, trim, whitespace collapse, and
case-folding may render once. Missing English remains honestly absent.

| Entity | Type | File | St | Role | Key signature |
|---|---|---|---|---|---|
| ＋ `BangLineKind` | type | `src/core/liturgy/massSpecials.ts` | ✅ | shared display classification for leading-`!` lines | `'suppress' \| 'verse-ref' \| 'rubric-text'` |
| ＋ `classifyBangLine` | fn | `src/core/liturgy/massSpecials.ts` | ✅ | classifies controls/references/rubrics without conflating translation identity | `(line: string) => BangLineKind \| null` |
| ＋ `shouldRenderPairedBangLine` | fn | `src/core/liturgy/massSpecials.ts` | ✅ | preserves a distinct translated bang-line and deduplicates only equal visible bodies | `(line: string, counterpart?: string) => boolean` |
| Δ `BilingualText` interleaved branch | UI | `src/ui/BilingualText.tsx` | ✅ / M-S8 | renders Latin first and the distinct English rubric/reference directly beneath it | `shouldRenderPairedBangLine(en, la)` |
| ＋ bilingual-rubric regression | test | `tests/bilingualRubrics.test.ts` | ✅ | proves translated rubrics survive, identical references deduplicate, and controls never leak | Node test |

### 12.3 Decision 27 — semantic deduplication, never marker deduplication

Formatting/control syntax determines presentation class only. Deduplication
requires equality of normalized visible content; the existence of matching
markup on two language planes is never sufficient. This applies to rubrics and
scripture citations and is deliberately implemented as a pure tested policy,
not an inline JSX shortcut.

### 12.4 Verification gate

`DOCS/TEST_RUBRIC.md` row `M-S8` is binding. Unit tests must cover the two
reported Ordo rubrics, identical and distinct citation pairs, control-line
suppression, and the actual renderer's use of the policy. A working narrow
artifact must show each Latin rubric followed by its English translation with
no raw `!*`/`!&` controls. Architecture and rubric are amended before code;
the working-artifact observation remains an explicit release gate.

**Implementation verification (2026-09-01).** Focused regression 5/5; strict
TypeScript project build clean; all tests not requiring LFS corpus bytes
246/246 with 3 declared skips; production `vite build` passed. The full corpus
suite cannot execute from the GitHub mirror while Forgejo is offline because
`assets/missal.db` is intentionally a Git LFS pointer there; its failures are
uniform `file is not a database`, not assertions in this change. M-S8 remains
pending direct observation on a working artifact containing the real corpus.


## Shared release parity amendment (2026-09-13)

The current entity table and release flow for `ReleaseState`, `getSourceHead`,
`stageRunsOnHost`, `PENDING_RELEASE_EXIT_CODE`, `main`, `runCommand`,
`runReleaseStage`, release entry scripts, Windows cross/native packaging,
Windows package identity, Android release/linker/symbol packaging, required
artifact matrix and release regressions are in
[the release parity contract](ARCHITECTURE/sanctissimissa-v1.39.15371-release-parity-20260913.md).
It supersedes the earlier successful-skip behavior of windows-msi/windows-msix.
Linux AppImage/deb, Windows cross EXE/NSIS and native EXE/MSI/MSIX, Android
APK/AAB/symbol ZIP, and web/PWA share one complete release stamp. Missing
hosts remain pending; BP.1 Play delivery and native installation/Store
verification remain explicit release obligations.

### Lite publication target (operator request 2026-12-11; pending signoff)

For this Lite checkout, the sole publication target for `build_all.sh`,
`build:web` and `deploy:web` is `https://lite.sanctissimissa.com`. This
supersedes the destination in the historical release contract below. The
previous generation retains its own deployment and DNS configuration.
`scripts/deploy-web.mjs` publishes the completed `dist-web` tree using the
explicit Lite domain. A failed publication leaves the web-deploy stage
pending for that same domain. A release receipt for another domain cannot
satisfy Lite publication. Verify the served release version and the digest
of the served `/missal.db` against the MSI 4090 build artifacts.

### Automatic Surge web publication (operator request 2026-09-18; pending amendment signoff)

Every successful web build in the release train publishes the generated PWA to
`https://sanctissimissa.surge.sh`. Add `web-deploy` immediately after `web` in
`scripts/release-state.mjs` and its declaration/acceptance contracts. Both native
Linux and Windows may execute this stage; a shared release state records success
once. It runs before platform packaging, so a pending Windows installer does not
prevent web publication. `collect` requires this stage along with the other
required stages. Existing release states from an earlier source continue to use
the existing source-mismatch protection, not an implicit migration.

`scripts/deploy-web.mjs`, exposed as `npm run deploy:web`, publishes only the
completed `dist` web output to the fixed domain using a pinned Surge CLI dependency.
It requires `dist/index.html`, prepares the SPA fallback `dist/200.html`, and
invokes the CLI with explicit project/domain arguments and inherited terminal
output. Credentials come from the host's Surge login or environment, never
committed files, browser configuration or diagnostic output. Missing credentials,
missing build output and publication failures return nonzero; the release stage
remains incomplete and can be retried without stamping again. `build:web` builds
then deploys; `build:vite` remains build-only because native packaging uses it.
Deployment does not perform a second build or version stamp.

For this requested release, the operator authorizes exactly one minor increment
from the current source version, performed by the existing fresh-release stamp.
Do not pre-stamp this source edit and then stamp again when starting the release.
Resume and deployment retries retain the same complete version across web and
native artifacts. If the host has an older release state, explicitly starting the
new release preserves that state using the existing restart/archive behavior.

Acceptance: hermetic release tests prove web build precedes publication, failed
publication remains retryable, resumed publication causes no second stamp, and
successful publication is skipped on later resumes. A real release additionally
verifies the deployed web version at the target domain. Documentation or a mocked
CLI result alone is not evidence of a live deployment.


## RevenueCat commerce product wave amendment (2026-09-17)

**Operator instruction (2026-09-17):** create the complete commerce catalog in
RevenueCat — every catalogue item, not a pilot subset. This executes the
operator-provisioning step named in
`DOCS/ARCHITECTURE/bookstore-service-20260913.md` §11 and CHECKLIST BI.4 via
the RevenueCat plugin/MCP and dashboard.

**Authoritative machine-readable table:**
`content/library/commerce.seed.json` (committed; generated from
`content/library/catalogue.seed.json`). It is the single source for product
IDs, entitlement lookup keys, prices, offering/package composition, and the
post-creation RevenueCat internal IDs (`rcProductId`, `rcEntitlementId`),
which are recorded back into it after creation. Conventions:

- **Edition IDs / slugs:** `kebab(title-up-to-first-comma)-en`; on collision
  the full title slug, then a `-cNNN` suffix; ASCII NFKD, en/em-dash → hyphen.
  Collections use their existing kebab id as the edition id.
- **Entitlement lookup keys** follow bookstore contract §2 exactly:
  `reference_<editionId>` per paid edition/collection; `study_library_all`
  global; `companion_ondevice` per §7.6. 70 entitlements total.
- **Product IDs** (mba.robin namespace): `mba.robin.sanctissimissa.iap.book.<editionId>`,
  `…iap.bundle.<bundleId>`, `…iap.companion_ondevice`,
  `…sub.study_library_all_monthly|_annual`, `…consumable.roche_credits_500|_1100`.
  80 products total.
- **Free policy unchanged:** Haydock (C002) is permanently free — no product,
  no entitlement, never charged even inside a bundle; personal study tools and
  lore stay free; a Companion purchase is optional and never gates a core
  workflow (§9.4). 60 of 61 works are paid candidates at USD 2.99; collections
  1.99; bundles 9.99; all-library subscription 2.99/mo or 14.99/yr; Companion
  one-time unlock 9.99 (non-consumable, grants `companion_ondevice`).
- **$ROCHE credits (new):** a RevenueCat **virtual currency** (`ROCHE`, created
  2026-09-17) — balances are held and reported natively by RevenueCat. Sold
  only through consumable credit-pack products that grant the currency
  (500 credits = 4.99 USD; 1,100 credits = 9.99 USD). Redemption parity
  100 ROCHE ≈ 1 USD: works 300, collections 200, bundles 1000 ROCHE.
  Companion and library subscriptions are cash-only. Spending credits on
  editions (and the resulting entitlement grants) is future app-side work via
  the SDK spend + `DOCS/ENTITLEMENT-SYNC.md` bridge pattern.
- **Offerings:** `companion_unlock` (lifetime package) and `bookstore` (all
  product packages). The existing `default` offering is untouched. Each new
  offering carries one dashboard graphical paywall ("Companion Unlock",
  "Bookstore") with honest copy per LS.06 — real prices and terms, no invented
  discounts, no fake ownership; the Bookstore paywall states cash or $ROCHE
  credits.

**Sales gate unchanged:** products existing in RevenueCat does not put any
text on sale. Editions remain `candidate` pending exact-edition rights review;
nothing is delivered until the bookstore service publishes signed packages for
`ready` editions (BS-S flow). Google Play product creation in Play Console,
Play app linkage, and sandbox purchase verification are explicit pending
operator obligations (BI.4a); web checkout wiring remains LS.08/LS.09.

### Companion startup and recovery correction — operator directive 2026-09-18

The Companion guides a nontechnical, often elderly reader through preparation.
All builds, including development builds, render only authored product messages;
exceptions, identifiers, provider diagnostics and stack traces stay in developer
logs. Model names and approximate download sizes belong in optional choices;
quantization, licences and runtime details do not belong in the setup flow.

`src/core/chat/runtime.ts` resolves the installed Tauri bridge through the official
API; installed apps do not silently select a browser engine. Browser choices come
from the actual WebLLM manifest. `src/core/chat/feedback.ts` owns the closed set of
setup/recovery messages. `ModelPicker` owns checking, idle, downloading, verifying,
downloaded, failed and unsupported states. Downloaded describes stored bytes only.
`ChatView` owns idle, starting, ready and failed engine states. Ready requires successful
engine initialization for the selected model. Selection changes unload the previous
engine and prepare the selected one; stale completion cannot replace a newer choice.

First open offers “Prepare Companion”, explains the one-time download and its
approximate size, and offers “Return to Missal”. Preparation reports connecting,
received-byte progress, checking downloaded files and starting. Progress is tied to
the operation's stable identity, not a digest that changes during ingestion. A slow
operation remains visible and cancellable; a stalled transfer ends in recovery.
Failures explain that preparation could not finish, preserve typed questions and
provide “Try again”, model choices and “Return to Missal”. Sending requires ready;
starting or unavailable states leave the draft editable. Technical errors are not
assistant messages. A failed/empty/partial reply has a separate recovery notice.

Native downloads use exact server lengths for catalogue-only size estimates, retain
known-digest integrity checks, publish the returned digest/size, and persist that
identity per URL before reporting downloaded. Native model-store commands use Tauri
camelCase arguments and the same configured scope on begin/write/finish/lookup.
Native generation uses the official Channel.onmessage API and throws failures to the
controller rather than yielding exception strings as tokens. Browser initialization
checks prebuiltAppConfig.model_list, and relays actual initialization progress.

Acceptance requirements (not all completed): tests exercise real SDK surface shapes, unknown-digest multi-chunk
acquisition, rounded catalogue sizes, HTTP failures, denied grants, cancellation,
selected-model replacement and sanitized feedback. Browser visual checks cover
first use, progress, failure, retry, large text and mobile controls. Native-device
model load and reply remain a separately reported qualification; fixture execution
alone does not prove that an APK works on the operator's phone.

### Live diagnostics window — operator directive 2026-09-18

A quiet “Diagnostics” button at the bottom of Settings opens an app-global,
nonmodal, draggable/resizable windowlet, retained across workspace navigation.
Dock/undock, pause display (capture continues), follow latest, text/source/severity
filters, clear, copy and JSONL download are real actions. Closing affects visibility
only. The same local in-memory recorder runs from startup in development and release;
normal screens continue to show authored guidance. A standalone pop-out is attempted
only on an explicit click, falling back to the floating window if unsupported.

`src/core/diagnostics/store.ts` owns ordered immutable event snapshots: sequence,
ISO timestamp, elapsed monotonic milliseconds, source, level, operation, correlation
ID and JSON-serialized raw details/errors (including stack/cause). Retain the most
recent 4,000 events; report how many were dropped. `capture.ts` records console,
uncaught errors, unhandled rejections, resource failures, fetch request/headers/
failure and native invoke request/result/failure. Native calls include precise
command names and elapsed times. Binary arrays are represented by exact byte counts;
no automatic upload occurs. Model pipeline events record selected IDs, provider
resolution, download byte counts, verification identity, native load stages/progress
and WebLLM's original progress report. No diagnostic interpretation replaces the
recorded payload. Sequence is receipt order across layers; native-origin time is
retained separately. Diagnostic recording must not throw into application work.

`DiagnosticsWindow.tsx` renders text with React escaping, debounces redraws to 100ms,
and stays independently usable while models prepare. A paused/filtered view is
labelled; export offers the complete retained buffer, not only displayed rows.
The native progress channel reports the loader's actual callback fraction. Missing
instrumentation is not inferred as success; a start without a matching end remains
visible as pending evidence. Native library stderr needs its own capture adapter;
command/progress events are explicitly labelled as such.

### Holy Mass navigation correction — operator directive 2026-09-18

The Holy Mass home screen is exclusively the Mass map. Remove its Missa / Scriptura /
Horæ mode switcher. The left rail owns workspace navigation: Holy Mass always selects
the Mass map; Sacred Scripture and Divine Office keep their independent workspaces.
Remove the unused alternative routes and their local state from SubwayMap entirely. Preserve the expand
full-detail control. Test Scripture → Holy Mass and Divine Office → Holy Mass.

### Preferred model and persistent orientation — operator directive 2026-09-18

`config/companion-defaults.json` chooses `unsloth/Qwen3.5-2B-GGUF`, displayed as
“Qwen 3.5 2B”, as the native default when supported. LFM is manual-only for automatic
selection. An explicit user selection persists and takes precedence. Browser choices
must remain executable browser artifacts; do not relabel an unrelated browser model
as Qwen 3.5 2B. Selected/recommended names and the change control are visible before
preparation. `CompanionModelsProvider` shares the same selection/download state across
Settings and Companion. No large first-run download starts without Prepare.

`{completed, step}` persists at localStorage key `sanctissimissa.orientation.v1`. While the configuration
`offerOrientationUntilCompleted` is true, each new app launch offers or resumes the
orientation until Finish is selected after the final step. “Later” suppresses only this
session. Settings can restart it. Steps use actual `data-guide` elements: Holy Mass,
Missal Reader, Sacred Scripture, Divine Office, Settings and Companion. The nonmodal
guide highlights the real element, follows layout/scroll changes, and “Show me” clicks
that exact visible element. The guide remains functional before the language model is
ready; explanations generated by the Companion require the real initialized engine.

The chatbot receives a DOM snapshot of the allowlisted visible controls and current
orientation step as context. It can propose `[[guide:<id>]]` to highlight a registered
control; invalid or missing targets are recorded, not executed. User-selected “Show me”
activates the highlighted control through its normal click handler. No arbitrary JS,
CSS selectors, destructive actions, purchase or export/import operations are exposed.
Tour instruction text is authored UI; it is not displayed as a generated chatbot reply.
The user can ask questions in Companion, request explanations, and continue the tour;
model failures leave the working on-screen guide and pending completion state intact.

## Orientation geometry, feedback plane, and universal default model amendment (2026-09-18)

Operator directives (verbatim, this date): "move the 'Orientation walk-through'
notification at the bottom left somewhere else--and make sure it is moveable by
dragging: it is obscuring the text box to type in"; "In the linux, it defauted
to full-screen, also, obscuring all of the Mass; ... the main USP of the main
feature cannot be completely obscurfed by a supporting function"; "progress
animation/spinners with percentages are critically important ... even feedback
of a button 3D 'pressing,' clicking, changing colour on press"; "The universal
default model should be the qwen3.5:2b and no heavier without their expressly
choosing it."

**A. Orientation walk-through card geometry.** The guide card (`.orientation-guide`)
and the offer card (`.orientation-offer`) are small floating assistant surfaces
and are never full-bleed on any platform: hard caps `max-width: min(340px,
calc(100vw - 32px))` and `max-height: 40dvh`. Default anchor for both is the
TOP-RIGHT of the viewport, below the app header — never over the chat composer
and never obscuring the Mass view by default. The guide card is draggable by
pointer: the card's heading is the grab handle (`cursor: grab`); the dragged
position persists under localStorage `sanctissimissa.orientation.pos.v1` as
`{left, top}` and is clamped inside the viewport on drag and on window resize.
Step semantics (`Show me`, `Ask Companion to explain`, `Back`, `Next`,
`Finish orientation`, `Continue later`) are unchanged.

**B. Feedback plane (global).** Every button shows hover, pressed
(`:active` — a visible translate/brightness change), and disabled states
globally; any asynchronous wait longer than ~300 ms presents a busy indicator.
Model download and model preparation keep their percentage `<progress>` rows;
generation shows a live "Generating … Ns" elapsed indicator with the streamed
partial reply visible as tokens arrive and a cancel affordance while a
generation is in flight; failures surface as inline recovery messages, never
silently. A supporting surface may delay, but never destroy, the user's view
of the Mass (the product's USP).

**C. Universal default model.** `unsloth/Qwen3.5-2B-GGUF` ("Qwen 3.5 2B") is
the universal first-run default on every platform (desktop native, WebLLM,
Android). Automatic resolution NEVER selects a heavier model: if the preferred
2B entry is unavailable, resolution returns no automatic default and the picker
presents the explicit choice; heavier models enter use only by express user
selection. The automatic-qualified-default fallback that ranked any
non-manual-only model is removed.

## Whole-card orientation interaction, workspace-aware placement, and hosted OpenRouter debug default (2026-09-18)

**Status: drafted — pending operator signoff (amendment-sequence gate, CLAUDE.md).**
No CHECKLIST stanza derives from this section and no code is written under it
until the operator signs off and `DOCS/ARCHITECTURE-SIGNOFF.md` records the entry.

Operator directives (verbatim, this session):

- "the method of dragging by clicking on the title with no indication to, is so
  extremely unintuitive it would be a turnoff and frfustration either mke it
  draggble anywhere you click on it or add window dressing like MS Windows. But
  better to jsut allow dragging by clicking anywhere on the box"
- "i closed it. you cannot coninue testing on the webapp until you fix the
  atomic.bot chatbot on webapp"
- "easier, replace the webapp/pwa and FOR NOW default for all platforms, to
  openrouter/free as per api key in admin-manual we are losing too much time to
  the chatbot problems and making no progress; so fowr now, make the default to
  use hosted openrouter/free. But leave everything in place to fix--openrouter
  is for debug only because it is not scalable"

Supporting operator requirements from the same date (placement/interaction
contract): a useful initial position is provided automatically; position
derives from actual available workspace and occupied panels, not a fixed
browser corner; when space is insufficient an explicitly designed compact
presentation is used instead of covering essential controls; a
keyboard-accessible placement/reset alternative exists; saved geometry is
validated on initial display, reopening, viewport resize and panel-layout
changes; the guide stays compact; all tour flows are preserved.

### D. Orientation card interaction and workspace-aware placement (supersedes the drag/anchor mechanics of §A; §A's size caps and step semantics stand)

The offer card (`.orientation-offer`) and the guide card
(`.orientation-guide`) are pointer-draggable **by pressing anywhere on the
card** — not only the heading. Drag engages when the pointer travels more than
4 px from pointer-down; a press released under the threshold is an ordinary
click and buttons/links on the card keep working (no `preventDefault` on
pointer-down unless drag engages). While dragging, the card takes pointer
capture, gains the `dragging` class, suppresses text selection
(`user-select: none`) and clamps through the existing `clampGuidePos`; release
persists through the existing `saveGuidePos`
(`sanctissimissa.orientation.pos.v1`). The whole card shows `cursor: grab`
(`grabbing` while dragging) and `touch-action: none`. The card header carries
a visible grip glyph `⠿` and the hint "Drag to move", so the affordance is
discoverable even though the whole card is the handle. Recorded tradeoff
(operator-selected): drags starting on body text move the card rather than
select text; card prose is short and selection elsewhere is unaffected.

Keyboard placement and reset: both cards are focusable (`tabIndex={0}`); with
focus, ArrowLeft/Right/Up/Down nudge the card 16 px, Shift+Arrow nudges 96 px,
Home resets the card to the resolved default placement, and every nudge/reset
persists via `saveGuidePos`. A visible "Reset position" button in the actions
row performs the same reset for pointer users.

Workspace-aware placement — new module `src/core/orientation/layout.ts`:

- `export const ORIENTATION_GAP = 8;`
- `export interface OccupiedRect { left: number; top: number; width: number; height: number }`
- `export function occupiedRects(root: Document): OccupiedRect[]` — live
  `getBoundingClientRect()` of `.chat-panel` (the docked/floating Companion,
  only when present with non-zero area), `.rail` (collapsed or full), and
  `.masthead` (the app header zone). `.mapstrip` is inside the flow below the
  masthead and is not treated as occupied.
- `export function resolveGuidePlacement(viewport: { w: number; h: number }, occupied: OccupiedRect[], card: { w: number; h: number }, saved: { left: number; top: number } | null): { left: number; top: number } | 'compact'`
  — (1) if `saved` is finite, fully inside the viewport with an 8 px inset, and
  the card at `saved` intersects no occupied rect (grown by
  `ORIENTATION_GAP`), return `saved`; (2) otherwise scan anchor candidates in
  priority order — top-right, bottom-right, top-left, bottom-left — each
  placed 16 px from its viewport edges with top anchors starting below a
  64 px header zone, and return the first candidate whose card rectangle fits
  the viewport and avoids every occupied rect; (3) if no candidate fits,
  return `'compact'`. Integer coordinates.

Compact presentation: when `resolveGuidePlacement` returns `'compact'`, the
card renders with class `orientation-compact` — padding 10 px,
`max-width: min(300px, calc(100vw - 24px))`, `max-height: 32dvh`, the step
body collapsed behind a `<details><summary>Details</summary></details>`
disclosure, actions row preserved (wrapping) — docked at the top of the
largest free horizontal band. The card never expands to solve overlap
(§A caps stand: 340 px / 40 dvh non-compact).

Validation triggers — placement is recomputed on: card mount, every `step`
change, the `START_GUIDE` and `OPEN_COMPANION` window events, window
`resize`, and a `ResizeObserver` attached to `document.documentElement`
(panel dock/undock/resize changes the root box). A recomputation that yields
a position different from the saved one both applies it and persists it
through `saveGuidePos` — stale, off-screen or obstructive positions
self-heal on initial display, reopening, resize and panel-layout changes.
The initial mount no longer applies saved coordinates unclamped: mount runs
`resolveGuidePlacement` first.

Unchanged: step semantics (`Show me`, `Ask Companion to explain`, `Back`,
`Next`, `Finish orientation`, `Continue later`, Settings restart via
`START_GUIDE`), completion key `sanctissimissa.orientation.v1`, offer gating
`offerOrientationUntilCompleted && !saved.completed`, `.orientation-target`
highlighting, hard size caps, and the never-full-bleed/never-over-the-USP
rules of §A.

### E. Hosted OpenRouter debug default — all platforms, temporary (supersedes the automatic on-device default; local stack retained)

The Companion's **automatic default engine on every platform (web/PWA,
desktop, Android) is a hosted OpenRouter free-tier provider**, effective
immediately for the debug period. The local engine stack — native llama.cpp
(`NativeRunnerProvider`) and browser WebLLM (`WebLlmRunnerProvider`) — is
**retained in full** and remains selectable in the picker; nothing is deleted.
This supersedes the same-day instruction "Do not … introduce a hosted
fallback" (recorded verbatim above in this session's history) and re-scopes
§C: §C's heavier-never-automatic rule continues to bind **local** model
selection; the automatic **engine** default is hosted until the operator
reverts this. No entitlement is created or gated: this is not the §7.6 metered
`HostedEngine`/`companion_hosted` product tier and must not be represented as
scalable.

Entities:

- **`reusable-chatbot/engines/hosted-openrouter/index.ts`** —
  `export class HostedOpenRouterProvider implements IInferenceEngine`.
  Constructor `(apiKey: string, model: string, fallbackModel: string | null, onProgress?: (fraction: number, text: string) => void, log?: (operation: string, detail: unknown) => void)`.
  `probe()` returns a `CapabilityReport`-shaped report with
  `runtime: 'web'`, `accelerations: ['hosted-openrouter']`,
  `contextCeiling: 32768`, `memoryBudgetBytes: Number.MAX_SAFE_INTEGER`,
  `notes: 'debug hosted default — not scalable'`. `init(config)` validates the
  key and model are non-empty (no network call; failures surface on first
  generation). `generate(session, req, signal?)` POSTs
  `<baseUrl>/chat/completions` with headers
  `{ Authorization: 'Bearer <key>', 'Content-Type': 'application/json', 'HTTP-Referer': <appUrl>, 'X-Title': <appTitle> }`
  — `<appTitle>`/`<appUrl>` are **build-time `.env` identity**
  (`VITE_APP_NAME` / `VITE_APP_URL`, supplied by the host at construction;
  the provider never bakes in one app's name or domain — the codebase
  dual-builds sanctissimissa and helloword, so everything app-specific is
  `.env`-configured at build time) — and body `{ model, messages, stream: true, max_tokens: req.maxTokens ?? 4096, temperature: 0.7 }`,
  parses SSE `data:` lines and yields real provider token deltas; HTTP errors
  throw with the status; an HTTP 404 for `model` retries exactly once with an
  explicitly configured `fallbackModel` when set and different (capability,
  not configuration — see the config clause); `AbortSignal` cancellation
  stops the stream. `close()` is a no-op; `batchScore` throws unsupported.
- **`resolveHostedEngine`** in `src/core/chat/resolve.ts` —
  `(key: string | undefined, onProgress?) => Promise<Resolution>`: key absent
  → `{ kind: 'unsupported', reason: companionFeedback.hostedKeyMissing }`;
  otherwise `{ kind: 'ready', engine: new HostedOpenRouterProvider(...), config, label: '<modelLabel> · hosted (free)' }`.
- **ChatView prepare order** (`src/ui/ChatView.tsx`): with no explicit local
  selection, `resolveHostedEngine` is tried **first** on every platform and a
  ready result is adopted (`controller.useEngine`); hosted failure falls
  through to the existing native/web resolution. An explicit picker selection
  of a local entry forces that local engine for the session; a picker
  selection of the hosted entry forces hosted. The engine chip reads `HOSTED`
  while the hosted engine is active.
- **`config/companion-defaults.json`** gains exactly:
  `"hostedProvider": { "kind": "openrouter", "baseUrl": "https://openrouter.ai/api/v1", "model": "openrouter/free", "modelLabel": "OpenRouter Free" }`
  (model id verified live on the public OpenRouter catalog 2026-09-18).
  **Fallback is a capability, not a configuration** (operator, 2026-09-18:
  "only specify openrouter/free for hosted openrouter"; "do not use
  fallbacks that can fail more than the default" — the shipped config sets
  no `fallbackModel`; `z-ai/glm-5.2:free` was removed from it because it can
  fail more than the openrouter/free primary. The provider keeps the
  mechanism: a 404 retries exactly once with an explicitly configured
  `fallbackModel`, never with a heavier-flakiness default).
- **Picker** (`src/ui/ModelPicker.tsx`): the first choice is the hosted entry
  — id `hosted:openrouter`, display name `<modelLabel> · hosted (free)`, no
  download state, instantly preparable. Local entries (including the Qwen 3.5
  2B native preference and their honest "Not available on this device"
  markings) are unchanged below it.
- **Authored feedback** (`src/core/chat/feedback.ts`) gains:
  `hostedKeyMissing: 'The hosted Companion is not configured on this build. On-device choices remain below; you can keep using the Missal.'`
  and
  `hostedNetwork: 'The Companion could not reach the hosted service. Check the connection and try again — the Missal keeps working.'`.
  Hosted generation reuses the §B elapsed indicator, streamed partial reply
  and Stop affordance; no engine is reported working until an actual reply is
  observed.
- **Secrets by pointer** (`scripts/provision-secrets.mjs`): a new
  MATERIALIZATIONS entry `OPENROUTER_API_KEY` dereferences the canonical
  cleartext (Admin-Manual `CREDENTIALS/api-tokens.md` § OpenRouter, var
  `OPENROUTER_API_KEY`) into the gitignored `.env.local` as
  `VITE_OPENROUTER_API_KEY=<value>` (preserving unrelated lines; absent
  pointer warns, dangling pointer fails, per the existing regime). The web
  build reads `import.meta.env.VITE_OPENROUTER_API_KEY`. Cleartext never
  enters the repo, transcripts, or command echoes.
- **Diagnostics**: `debugEvent('hosted-openrouter', operation, detail)`
  for `init`, `stream.start`, `stream.end`, `fallback`, `error` — never the
  key or Authorization header.
- **CSP**: no change — `connect-src` has allowed `https:` since `2c1d163f`.
- **Exposure record (binding honesty):** the key ships inside the public web
  bundle on surge.sh and inside desktop/Android builds; any user can extract
  it. This is accepted **only** for the debug period ("openrouter is for
  debug only because it is not scalable"); the key must be rotated before any
  non-debug exposure, and the scalable design remains the §7.6 metered proxy
  behind the `companion_hosted` entitlement — explicitly NOT implemented here.

### F. Version uniqueness (binding record; no new mechanism)

`v1.58.28951` was stamped at `3bbd4960`; code commits `1ca2ba86`, `5b487d11`,
`e9a9283c` (OG.1–OG.5) and `c3cc281d` landed afterwards without an increment,
so changed source carries the same displayed version as the shipped v1.58
build — the duplicate-version defect (Admin-Manual NO-DUPLICATE-VERSIONS;
v1.58 fixed-in-place incident, same day). Binding: the next build's
fresh-release stamp performs exactly one minor increment (→ `1.59.<epoch
minutes % 100000>`) through `scripts/stamp-version.mjs` + the release driver;
no pre-stamp of source edits; resume and deploy retries keep the one version;
no artifact is ever overwritten with different bytes under a version another
build already used; and release verification must confirm the running app's
displayed version, the produced artifacts, and the canonical version files
(`package.json` / `src-tauri/tauri.conf.json` / `src-tauri/Cargo.toml`) all
agree on that new version.

## Companion DOM read/write and functional lore on the 32k budget (2026-09-19)

**Status: drafted — PENDING OPERATOR SIGNOFF (amendment-sequence gate, CLAUDE.md).**
No CHECKLIST execution and no code lands under this section until the operator
signs off and `DOCS/ARCHITECTURE-SIGNOFF.md` records the entry.

Operator directives (verbatim, this session): "It must not be 768: read/write
DOM is stipuolted by spec. That is wholly vasdylu recklessl4y insufficient";
"16384 to 32768"; "it was stipulated by spec at 32k"; "and r/w DOM access and
funcional lore"; "ARCHITECTURE.md -> CHECLIST. then hold for sinoff".

The 32768-token reply/context ceiling (executed this session) exists to serve
two spec'd Companion capabilities this amendment now completes on the hosted
path (local engines inherit the same contracts):

### H.1 Companion DOM read/write (guide command plane)

The Companion manipulates the real UI only through the same handlers a user's
own clicks drive — never synthetic routing, never arbitrary JS/CSS selectors
(existing security clause stands). Command grammar, appended by the model at
the END of a reply, parsed by `stripGuideCommands`/`applyGuideCommand`:

- `[[guide:<id>]]` — highlight a registered visible target (existing).
- `[[open:<view>]]` — navigate to a rail view; `<view>` ∈ the `View` union
  (`map|reader|annotations|calendar|office|bible|journal|homily|settings|about`);
  executed by clicking the corresponding rail button's handler.
- `[[focus:<section>]]` — scroll the active reader to a real rendered
  `data-section` anchor via the existing `focus {section, nonce}` routing.
- `[[date:<iso>]]` — set the liturgical date through the existing date
  control's set path (valid ISO only; invalid recorded, not executed).
- `[[homily-draft:<litKey>]]` — open the homily draft for that liturgical
  key in `AccompanimentEditor` with the reply's text staged as an
  insertable, provenance-marked (`generated`) block; the insert happens only
  on the user's explicit **Insert** action — the Companion never silently
  mutates a user's authored draft (§7.6 curation rule).
- `[[annotate:<nodeKey>]]` — create an annotation (quote = the reply's cited
  phrase or the current selection; note = the reply's explanation excerpt)
  through the existing range-anchored annotation plane, only when
  `<nodeKey>` matches a live rendered anchor; otherwise recorded, not
  executed.
- `[[concordance:<term>]]` — run the existing concordance/nucleated search
  for `<term>` and open the results in `MeaningPanel`.
- `[[journal:<term>]]` — same search, routed into `JournalSidecar` as a
  capture-ready source list (the existing capture machinery).
- `[[show-path:<a>> <b>> <c>]]` — the didactic path walkthrough (§H.4): a
  `>`-separated ordered step list, each step a registered guide target id,
  `view:<View>`, or `section:<anchor>`; the tour engine walks the user
  through the path one haloed step at a time.

Every write-command resolves against the live DOM/allowlist at execution
time; unknown ids, invalid dates, absent anchors and non-visible targets are
recorded in Diagnostics (`companion` source, `command.rejected`) and never
executed. `guideContext()`'s system block is extended to document the
available commands AND to carry the live context the model needs to use them
sensibly: current view, current date, active reading focus section, the
registered visible controls (existing list), and — when relevant — the open
homily draft's liturgical key/title and the current text selection/section
(so homily inserts and annotations target what the user is actually
looking at). **Visibility awareness (operator, 2026-09-19): "it must be
aware of what is visible"** — the context additionally carries a compact
`visible` snapshot assembled from the same allowlisted sources: rail
collapsed/full, companion panel state + dock mode, orientation card
state, tour/spotlight state, the scrolled-into-view reading section, and
which of the registered controls are currently on-screen (bounding-rect
intersection). Still an allowlisted structured report — never an arbitrary
DOM dump, and never page text.

New entities: `COMPANION_ACT = 'sanctissimissa:companion-act'` window event
(custom detail `{ kind: 'open'|'focus'|'date'; value: string }`); exported
`parseCompanionCommand(text): { kind; value } | null` and an extended
`applyGuideCommand(text): boolean` in `src/core/orientation/guide.ts`; the
App-side listener routes `COMPANION_ACT` through the existing nav/focus/date
handlers in `src/App.tsx`. ChatView strips the command suffix from the
rendered reply exactly as it does `[[guide:…]]` today.

### H.2 Functional lore (CompanionMemory on the chat path)

`src/core/companion/memory.ts` — class `CompanionMemory` (the §7.6 row made
real): `assemble(ctx: { view; date; focus }): string` builds the lore
system-context block from the sidecar `lore` table (`kind ∈ journey|parish|
persona`, user-visible AND user-editable elsewhere); `recall(query: string,
k = 5): MemoryHit[]` cosine recall over `sidecar_embeddings` using the
deterministic `embedText` (decision 4); `distill(turn: { question; answer }):
Promise<void>` appends a size-capped lore row (`kind 'journey'`, provenance
marked) after a debounced idle (2 min after the panel closes; capped at 64
distilled rows, oldest pruned; never during an active generation).

`ChatController`/`ChatView` integration (hosted path first, same assembly for
local engines): per turn the system context is persona + `guideContext()`
(DOM state + command grammar) + `CompanionMemory.assemble` + top-5 `recall`
hits for the user's question; the reply's `[[…]]` command suffix is parsed
and executed per H.1; a `Save insight` action on an assistant reply writes an
accompaniment (`provenance: 'generated'`, anchored to the current day/section)
through the existing accompaniment store — no new persistence surface (sidecar
`lore` + `sidecar_embeddings` + `accompaniments` already exist in schema).

Entity rows added to §7.8.6 by this amendment: `COMPANION_ACT` /
`parseCompanionCommand` / extended `applyGuideCommand` (`guide.ts`);
`CompanionMemory` (`src/core/companion/memory.ts`); ChatView `Save insight`
action. CHECKLIST stanza CL.1–CL.4 derives 1:1.

### H.3 Tour spotlight — dim the background, halo the point (operator, 2026-09-19)

"The guided tour at the beginning must be able to dim background and 'halo'
the oint eto be emphasized." While a tour step holds a highlighted target,
a `tour-spotlight` overlay renders: a full-viewport translucent veil (max 50%
dim — the Mass stays visible through it, honoring the never-obscured USP
rule) with a transparent cutout hugging the `.orientation-target`'s live
bounding rect (grown by 8 px), a soft `--gold` halo ring on the cutout edge,
and the veil fully pointer-transparent so the target remains directly
clickable ("Show me" keeps working through it). The cutout rect recomputes
on window resize, scroll and panel-layout announcements (the §D triggers);
`prefers-reduced-motion` removes the halo's gentle pulse (static ring). The
veil is `aria-hidden` and never holds focus — the guide card remains the
tour's control surface. Entities: the spotlight element + rect tracking in
`src/ui/OrientationGuide.tsx`; `.tour-spotlight` / `.tour-spotlight-cutout`
/ `.tour-spotlight-halo` rules in `src/styles.css`. CHECKLIST task OG.9
derives 1:1.

### H.4 Didactic path walkthroughs — the active ribbon (operator, 2026-09-19)

"to show how to navigate paths the user askd about, ike the coloured ribbon
bookmarks, sbut more actively didactic." When the user asks HOW to get
somewhere or HOW a flow works, the Companion answers with a `[[show-path:…]]`
command (§H.1 grammar) whose step list is walked by the tour engine:

- The reply's narration is split per step (the `COMPANION_ACT` detail carries
  `{ steps: [{ target, narration }] }`); `OrientationGuide` enters path mode:
  for each step in order it highlights the step's target with the §H.3
  spotlight (dim veil + halo), renders the step's narration in the guide
  card, and offers `Next` / `Back` / `Show me` (executes the step's own
  click/navigate action) / `End walkthrough`. A thin progress ribbon on the
  card (step markers like bookmarks, `--gold` for visited, `--accent` for the
  current step) makes the trail persistent through the walk.
- Step targets resolve through the same allowlist as every other command:
  registered guide ids, `view:<View>`, `section:<anchor>`; a step whose
  target is not live-rendered is skipped with a diagnostics record, never
  faked. The walk is user-paced and dismissible at every step; the veil and
  card obey the §D caps (never full-screen, Mass visible through the veil).
- Entities: path-mode state + ribbon in `src/ui/OrientationGuide.tsx`
  (`pathSteps`, `pathIndex`, `.tour-ribbon` markers), the `show-path` branch
  of `parseCompanionCommand`/`applyGuideCommand` (§H.1 file), and the
  narration-passing detail shape of `COMPANION_ACT`. CHECKLIST task OG.10
  derives 1:1.

### H.5 Mascot presence cadence — the subtle "I'm here" idle (operator, 2026-09-19)

"Have the intercom-stye mascot do the same animated but subtle 'i'm here'
once in a while to emphwsize the USP DOM-aware chatbot." The intercom badge's
existing gesture engine (`src/core/chat/gestures.ts`: jittered scheduler,
alternating cross-sign / wave, `prefers-reduced-motion` → static states) is
re-tuned from its frequent 12–20 s cadence to a deliberate **presence
cadence**: a subtle "I'm here" gesture once in a while — jittered 45–120 s
between gestures, each ≤ 1.2 s (a gentle scale-and-bob of the porthole plus
the existing gesture glyph), never while a generation streams, and only
while the badge is mounted (panel closed — the badge unmounts when open, by
design). The idle is an attention whisper, not a demand: no sound, no
overlay, nothing that touches the Mass view. Entity: the cadence constants
in `gestures.ts` (`PRESENCE_MIN_MS = 45_000`, `PRESENCE_MAX_MS = 120_000`)
replacing the current band; CHECKLIST task OG.11 derives 1:1.

### H.6 Reply formatting plane — bold, centred headings, tables (operator, 2026-09-19)

"responses need to at least format better" / "bold, centre, tables". Assistant
replies render through a **safe markdown renderer** — `src/ui/ChatMarkdown.tsx`
(block parse: `#`–`###` headings, `-`/`*` lists, `>` quotes, `---` rules,
GFM pipe tables, paragraphs; inline: `**bold**`, `*italic*`, `` `code` ``) —
emitting React elements only, never `dangerouslySetInnerHTML`, never raw
model HTML (the ResultSnippet security precedent). Presentation: section
headings render **centred** in the app's liturgical serif (the house voice);
bold/italic carry emphasis; tables render as bordered parchment tables
(`--card` surface, `--card-border` rules, `--gold` header rule), horizontally
scrollable when narrow; lists indent with proper markers. The renderer is
streaming-safe (idempotent parse of the accumulated text; partial syntax at
the tail renders literally until completed). ChatView renders assistant turns
through `ChatMarkdown`; authored UI strings and user turns remain plain.
CHECKLIST task CL.6 derives 1:1.

**H.3 amendment (operator, 2026-09-19): "highlight on DOM, mke button wave/tilt
and colour contrast it, etc."** — the attention language is two-sided. Besides
the veil+halo, the highlighted target ITSELF reacts: an interactive
`.orientation-target` gains (a) a gentle **wave/tilt** — rotate ±2.5° with a
1 px bob, 0.9 s, two iterations, `prefers-reduced-motion` → no transform
(colour only); and (b) a **high-contrast flip** — its surface elevates to
`--card`, a 2 px `--gold` border, ink darkened — unmistakable against the
dimmed surroundings. The same treatment (shared classes
`.orientation-target`, `.orientation-showing`) drives tour steps, Show me
pulses, and §H.4 show-path steps: one attention grammar everywhere the
Companion points. OG.9's contract extends to these rules.

### H.7 Preloaded prompt guides (operator, 2026-09-19)

"preloaded prompt guides, like 'How to Pray the Breviary' etc" — a fresh
Companion conversation offers curated starter questions as tappable chips,
so a newcomer sees immediately what the DOM-aware Companion can teach.
Authored-static content (INC-19: authored UI strings, never generated):
`src/content/companionPrompts.ts` exports `COMPANION_PROMPTS: { label:
string; prompt: string }[]` — the initial closed set, exact strings:
"How do I pray the Breviary?" / "How do I follow along at my first
Traditional Latin Mass?" / "Walk me through the parts of the Mass" / "What
is the difference between the Missal and the Liber Usualis?" / "How does
the Church's liturgical year work?" / "Explain today's feast and its
propers" (label authored; the sent prompt may append the app's current
date). ChatView renders the chip rail only while the conversation has no
turns; tapping fills the composer and sends. CHECKLIST task CL.7 derives
1:1.

## J. Bookstore in the left sidebar — Google Stitch screen binding (2026-10-05)

**Status: proposed amendment; awaiting operator signoff under CLAUDE.md.**
This section changes the Library entry point requested by the operator. It does
not approve the separate pending orientation amendment above. After explicit
signoff, record the architecture digest and this section's execution scope in
`DOCS/ARCHITECTURE-SIGNOFF.md` before deriving checklist tasks or changing code.

Operator request: "can you move the library to the left sidebar and rename it
bookstore and ensure it uses the Google stitch bookstore screen".

### J.1 Finished navigation and screen

The primary left navigation contains **Bookstore**, directly after Sacred
Scripture and before My Journal. Its view key is `bookstore`, its icon is `📚`,
its accessible name and collapsed-rail tooltip are `Bookstore`, and its guide
target is `nav-bookstore`. It participates in the existing active-state,
keyboard activation, responsive rail and browser/Android back-navigation flow.
Activating it displays `BookstoreView` in the main content area. The top-level
entry being moved is not also rendered as a Library button in the masthead or
a right-hand panel. The screen title is `Bookstore`.

The visual source is **SanctissiMissa Bookstore Screen**, Stitch project
`7192660594233084032`, screen `eeb7643f00314991ab7a325c9daa2216`:
https://stitch.withgoogle.com/projects/7192660594233084032 .
The existing frozen source is
`LIBS/UI/STITCH/sanctissimissa-library-20260913/bookstore.html`.
On 2026-10-05 its live Google HTML export matched the manifest's original
SHA-256 `dc5176385d927332e014e6bc4782aa34891113c5e9a64d74e0a6b0b5788245e9`;
the frozen adapted export matched
`fc877246d6cf20a1c64ebd6e351af48400b2a213c0f2daa1c8b833e57af64ebe`.

Use that export's editorial masthead, public-domain banner, search/filter
toolbar, category chips, catalogue cards and book-detail drawer. Preserve the
addressable elements below and the LS contract's mechanical React adaptation,
semantic theme tokens and 1100px responsive behavior. The app's existing rail
and Mass strip supply shared chrome; do not mount the export's duplicate
`#app-rail`, mobile header or specimen Mass journey strip. The editorial
headline remains "A Catholic library, ready for study."; it describes the
catalogue and is not a second navigation entry named Library.

### J.2 Entity and source bindings

| Exact entity | Target and anchor | Finished contract / exported binding |
|---|---|---|
| `View` | `src/App.tsx:42` | Add literal `bookstore` to the existing view union. |
| `NAV` | `src/App.tsx:44` | Insert `{id:'bookstore',ico:'📚',label:'Bookstore'}` after `bible`; explicit array order, no fractional ordering. |
| `RAIL_VIEWS` | `src/App.tsx:71` | Continue deriving from `NAV` and `UTIL_NAV`, so the existing allowlisted Companion open action reaches the same destination. |
| `App` | `src/App.tsx:510` and `src/App.tsx:613` | Shared rail buttons expose `title={n.label}` and `aria-current='page'` for the active destination; the main-content switch mounts `BookstoreView` for `bookstore`, using the existing LS shared-controller contract. |
| `BookstoreView` | `src/ui/library/BookstoreView.tsx:1` | Use `LibraryViewProps` from the LS entity table. Root `.library-surface`; bind the frozen `.editorial-masthead`, `.public-domain-banner`, `#catalogue-search`, `#author-filter`, `#state-filter`, `#offline-toggle`, `#category-filter`, `#results-count-text`, `#reset-filters`, `#catalogue-grid`, `#empty-state`, `#book-detail`, `#drawer-close`, `#edition-provenance`, `#purchase-options` and `#primary-action-btn` to LS catalogue, selection and access state. |
| Library surface stylesheet | `src/ui/library/library.css:1` | Scope the exported layout/styles under `.library-surface`; retain drawer geometry, card layout, theme compatibility and responsive reflow. |

`DOCS/ARCHITECTURE/library-study-20260913.md` remains the exact source of the
`LibraryViewProps`, catalogue, controller, reader and navigation contracts.
Its separate My Library collection semantics remain intact; this amendment
names the requested catalogue entry **Bookstore**, without renaming storage
entities or removing acquired books or personal study records. Its existing
sample-data prohibition applies: real catalogue counts and availability,
no specimen prices or ownership presented as live purchases. Purchase and
download behavior remains governed by the existing LS/service contracts.

### J.3 Baseline and verification boundary

The inspected local baseline is `f4feb4bb`. CodeGraph's current `App` source
contains neither a Library entry nor a mounted Bookstore screen; therefore
this is a screen-integration requirement, not evidence of a completed rename.
Preserve that distinction when deriving the execution recipe from LS.

The post-signoff rubric must verify one left-rail Bookstore entry, its exact
label and active state, activation of the exported bookstore surface, catalogue
filter/reset behavior, detail-drawer open/close and Escape handling, and back
navigation to the preceding view. Rendered verification compares the running
screen with the frozen source at desktop and narrow widths, including collapsed
rail discoverability and no horizontal overflow. Tests or presence of the
export alone do not establish visual integration. This amendment records no
implementation, build, deployment or runtime acceptance.

## K. SanctissiMissa Lite · Stitch reading journeys (proposal, 2026-12-16)

| Field | Value |
| --- | --- |
| Owner / architect | Robin / Codex |
| State | Design review only. No product signoff, application change or release implied. |
| Baseline | master beafe9b545ccb37a52d31bfafab0984bf138092d, v3.4.55531 |
| Inputs | [Migrated Stitch project 4226623906115001140](https://stitch.google.com/projects/4226623906115001140), formerly 9678867239625794505. Design 8e150836, HTML 56355ba4 plus migrated screen 21 |
| Dependencies | Existing reader, calendar, map, Office, Scripture, catalogue, study data and navigation |
| Execution | Codex owns the design prototype. Product implementation awaits approval, the signed digest and a derived CHECKLIST.md. |
| Verification | Compare export hashes, render all variants, exercise J1–J13, verify restoration of the selected phrase. Record results beside the designs. |

### K.1 Design boundary

The source is `LIBS/UI/STITCH/sanctissimissa-refresh-20261215/`. Keep the 21 original HTML files, desktop Settings from migrated screen 21 (`settings.desktop.html`), original/DESIGN.md and JOURNEYS.md unchanged. The 22 layouts comprise 14 phone, two tablet and six desktop exports. In a standalone design preview, use their actual DOM and per-file styling. A separate controller handles screen selection, local navigation, missing intermediate states and focus restoration. Preserve specimen data only in the preview. No app bundling, account calls, external purchases, web publication or release stamping occurs in this review. A prototype state is never evidence of a completed app task.

### K.2 Layout contract proposed for signoff

For the Lite refresh only, replace the single shell breakpoint upon approval. Below 700 CSS px provide Mass, Missal, Office, Scripture and More, with no side rail. More reaches the other nine destinations. Latin and English interleave. At 700–1099 px use a 64 px rail and parallel columns. At 1100 px and above use the grouped 232 px rail and optional 360 px study pane. Use the existing exports for each specified size. A missing size may use an explicitly identified phone specimen in the design viewer only. Never imply it is a completed native layout. Preserve parchment, ink, rubric red, seasonal accents, offline type, 44 px targets and the exact splash motto AD MAJOREM GLORIAM DEI.

### K.3 Journey contract

Open with the pulsating subway header in view. Open today's Missal at the current part. The Mass map opens the chosen station in that same celebration. Date changes update the celebration, Mass and Office together. A citation opens the referenced verses and Back restores the part. More groups Worship, Library, Study and utilities. Vespers reaches the selected Hour. Bookstore opens a work's details and an available text. My Library continues at the stored position. Unpublished titles cannot be purchased. Journal and Homily Writer retain the selected day's source while editing. Phone and desktop Settings use the same appearance preference. Changing Light or Dark applies immediately, survives navigation and relaunch, and preserves the reading position. Help returns to the previous context.

An annotation retains the source kind and stable source ID, liturgical day and celebration where applicable, part or verse ID, language, exact text range and surrounding quote. Open in context restores the correct document, expands its part, scrolls the range into view and visibly focuses it. Back returns to the same list, filter and scroll position. Resolve an outdated range only against an unambiguous quote within the same source. Otherwise retain the note, show its quotation and offer a return to the list. Never silently jump to today's default passage. The design witness is the Gaudete Introit, Philippians 4:5, “Dominus enim prope est.”

### K.4 Acceptance boundary

Use the 13 journeys defined in JOURNEYS.md, including visible intermediate states and return paths. Verify the actual reader on phone, tablet and desktop, including the 699/700 and 1099/1100 boundaries in product testing. The shipped app binds the design to live data, offline fonts and local assets, hides the unfinished chatbot, preserves existing reader functions and never substitutes the static exports for its data or handlers. The December 15 SM.1 approval applies only to the motto. Product evidence includes the rendered J1–J13 paths and a tested standalone APK, signed AAB and matching native symbols for the same version in the versioned release directory. Follow the existing release driver for desktop targets. Stop before store submission.

### K.5 Persistent pulsating subway header · operator correction 2026-12-16

| Field | Value |
| --- | --- |
| Owner / design / status | Robin / Codex / revised proposal for signoff. Supersedes the December 15 §K proposal. |
| Authority | The pulsating subway map is the primary product identity. The operator requires a persistent, non-scrolling header. This overrides previous strip suppression rules, including decision 17 and the static part tabs in the exports. |
| Inputs | Existing `src/App.tsx`, `src/ui/MapStrip.tsx`, `src/ui/SubwayMap.tsx`, `src/styles.css`, `src/core/model/massOrdo.ts`, reader and Office tracking, original 22 layouts |
| Execution | Preserve the existing map components and model. Use the highest configured GLM supporting reasoning off for bounded implementation tasks after approval. Verify the result independently. |

The shell owns one pinned subway header across all destinations and widths, including Holy Mass, More, Annotations, Settings and the desktop study panes. Keep it outside the scrolling document and the independently scrolling panes. Give it its own row below the safe area. The header neither scrolls in either axis nor hides, shrinks or shifts as the user reads. Opening the full vertical Mass map retains the header. Remove duplicate flat Mass part tabs. Keep the bottom tabs and rail independent of reading scroll. A transient dialog may cover the content without clearing the route.

Preserve the gold Catechumens line and burgundy Faithful line, ordinary stops, liturgical-colour interchange rings, conditional stations and a distinct current stop with an expanding 1.8 s ring. Retain the 4.2 s halo and 3.2 s ring of the full map's proper stations. Animate paint only. Reduced motion retains a steady ring, text and aria-current="step". A day-specific omitted part is muted, struck out and cannot become the current stop. The Advent specimen omits Gloria. The live rubric and available anchors govern actual dates.

Use a fixed-width overview of the route and a legible current stop. On narrow screens use the overview as a single control to open the full map, with separate previous and next actions of at least 44 CSS px each. Never require a horizontal swipe. On wider screens expose direct station actions when they fit. Keep the active label visible. Use stripStations, stationForAnchor and the existing reading-band observer with its programmatic scroll guard. Selection opens the precise reader anchor. Reading moves the indicator, never the header. Retain the Mass position across secondary screens and Back. Keep the existing Office parts and Scripture books contextual navigation in the fixed header in their workspaces, restoring the Mass position on return. The full map retains its expandable detail, branches and incipit flyouts.

For J1–J3 and J12 verify the top and width before and after vertical reading, nested scrolling, station selection and Back. Verify animation and static reduced motion, disabled omissions, no header occlusion and no horizontal scroll at 390, 820 and 1440 px and at both breakpoint pairs. No screenshot of static dots counts as proof. The review may use exported passages and existing station labels in a bounded specimen. Native acceptance requires live liturgy and the complete model.

### K.6 From a selected phrase to a homily · 2026-12-16

| Field | Value |
| --- | --- |
| Scope | Robin · SanctissiMissa Lite · Codex design review · depends on K.3 and K.5, existing annotation store, JournalSidecar, JournalView, HomilyPlanner |
| Goal | Make J2, J8, J9 and J12 one connected journey with independently stored writing. The persistent route keeps the reader's position. |
| Review witness | Select “Dominus enim prope est.” in the Gaudete Introit, mark it, comment, journal, draft and return. The isolated preview may store its own local specimens. Production uses the existing stores and real texts only. |

Selection offers a highlight colour, a margin comment or a linked journal entry. A highlight identifies one range. A comment stays with the range and can be edited without changing the journal. Annotations opens the selected range on its original source day. Journal retains an explicit source link and stores the reflection separately. Homily Writer shows linked entries for the chosen day and offers separate explicit insertion of the cited passage or the reflection. Never copy the private margin comment into the sermon by default. Keep the draft editable, savable, recoverable after reload and linked to the source. Opening the passage from the draft and returning must retain the draft and station. Prove the chain using a real selection, distinct texts and a reload, including a check for unintended comment inclusion. The operator signs the revised snapshot before production implementation.


## VB-P — Global version/build chrome and Play release qualification (2026-12-16)

| Metadata | Value |
|---|---|
| Amendment ID | VB-P.1 / architecture revision 1 |
| Product / package | SanctissiMissa / mba.robin.helloword |
| Baseline | master @ beafe9b545ccb37a52d31bfafab0984bf138092d; v3.4.55531; versionCode 300004 |
| Request owner | Robin L. M. Cheung, MBA |
| Architect / approver / coder | Architect prepares this contract; Robin explicitly signs the amendment; separate coder seat executes signed checklist only |
| KStore orchestration | project sanctissimissa; amendment VB-P.1; task IDs VB-P.01–VB-P.05; GLM-5.3 or highest available GLM with reasoning disabled; no task is claimable before signed architecture and checklist derivation |
| Scope | Web/PWA, Android phone/tablet/foldable, Linux desktop, Windows desktop; no new macOS target |
| State | PROPOSED — awaiting operator signoff; no implementation, build, release or Play acceptance implied |
| Rules | CLAUDE.md amendment sequence; I2 phase separation; CC2/CC7/CC11/CC12/CC14; TC14 local build; retain org signing identity and current master |
| Sources / verified date | Existing source baseline above; Android Developers page-size and Android 16/WebView inset guidance; Google Play target API policy checked 2026-12-16 |

### VB-P.1.1 — Contract: permanent bottom-right version identity

The always-visible, non-interactive version label is exactly `v${version}`
(e.g. baseline `v3.4.55531`). The third five-digit field already is BUILD;
never append a second build value or label the installer versionCode as build.
The rendered text comes from the stamped `version.json`, never a runtime
request, an environment fallback, a date calculation, a platform version string,
or a hardcoded sample. A newly stamped release necessarily displays its own new
version, not the baseline. Include the existing copyright in a distinct text
element (not part of the version string); About retains full metadata and the
same canonical version. A separately labeled versionCode remains diagnostic only.

The reusable package is `src/ui/version-chrome/`:
- `buildMetadata.ts` exports `BuildMetadata = Readonly<{version: string;
  versionBase: string; buildNumber: string}>`, `validateBuildMetadata(value:
  BuildMetadata): BuildMetadata` and `formatVersion(value: BuildMetadata): string`.
  Validate canonical decimal MAJOR.MINOR and exactly five decimal BUILD digits,
  versionBase equals the first two fields and buildNumber equals field three;
  reject inconsistent input with an Error, with no default fake value. Return
  exact version prefixed with lowercase v.
- `VersionBuildFooter.tsx` exports `VersionBuildFooter({metadata, copyright}:
  {metadata: BuildMetadata; copyright?: string})`. Render one semantic footer
  class `version-build-footer`, optional copyright span
  `version-build-copyright`, and a span `version-build-number` with
  `data-testid="version-build"` and exactly the formatted text. No tooltip
  dependency, click, focus target, live-region or duplicate number.
- `VersionChrome.tsx` exports `VersionChrome({metadata, copyright, children}:
  {metadata: BuildMetadata; copyright?: string; children: React.ReactNode})`.
  One root `version-chrome` with one content frame `version-chrome-content`
  and the footer as the second child. Content frame owns all application
  navigation, fixed overlays, modals, player, and routed content. Reusable
  files have no imports from SanctissiMissa and only React as peer.
- `version-chrome.css` is imported by the reusable chrome. Root covers available
  height/width, `display:grid; grid-template-rows:minmax(0,1fr) auto;
  min-width:0; min-height:0; box-sizing:border-box`. All four root paddings
  use overridable `--version-safe-top/right/bottom/left` with default
  `env(safe-area-inset-*, 0px)`. Style the content frame with
  `position:relative; contain:layout; min-width:0; min-height:0; overflow:hidden`:
  fixed-position descendant overlays are contained in row one, not the footer
  row. Footer uses normal document flow, no position:fixed, no z-index
  tricks. Right-align the unbroken version value; use wrapping flex with
  copyright on the left when it fits, or on a separate line above the version
  at narrow widths. Font >= 12px (0.75rem), line-height >= 1.4, tabular digits,
  selectable text, 8px minimum physical-right padding and 4px vertical
  padding, solid surface and readable text; theme integration uses
  `--surface`, `--ink`, `--card-border`, `--sans` with neutral defaults.
  The footer never relies on a breakpoint-derived nav-height constant.
- `index.ts` re-exports the public types/functions/components; README.md in
  this directory documents adoption: import bundle, pass stamped metadata
  and place navigation inside content frame. The downloadable source pack
  contains this folder plus its tests and metadata verifier (no customer
  placeholder or dependency on SanctissiMissa-specific strings).

### VB-P.1.2 — Integration and navigation contract

`src/main.tsx` imports stamped metadata and VersionChrome; mount both App and
DiagnosticsWindow inside the single VersionChrome content frame with the
existing copyright text. All routes and exceptional returns (share landing,
error/retry, early About, loading, React splash and expanded shell) inherit
the one footer. Remove the old App.tsx footer and its unused versionInfo
import; remove only the old .version-tag CSS rules. SplashScreen.tsx retains
its About button/motto and splash copyright treatment but does not repeat the
version; AboutView remains a labeled information surface with the same source.
The root and app grid use available frame height, not viewport-derived height.
Retain the rail's full/icon state, all navigation order, click handlers, hash
routes, browser back, settings and day-picker behavior. Set rail min-height:0
and vertical overflow:auto so controls remain reachable on short screens;
keep existing grid columns. Early About uses 100% frame height instead of
100dvh; share landing scrolls inside the frame with min-height:100% and
height:100%, overflow:auto rather than min-height:100vh. The splash is
contained by the frame; fixed tray/diagnostics/orientation/player/update chip
also remain in that frame. A fullscreen/popped-out in-app overlay maximizes
inside frame row one; it must not hide the version. Preserve modal layering
and keyboard/focus/back semantics. Adjust any affected fixed-height overlays
to max-height:100% of the frame, maintaining their existing behavior without
footer occlusion. A native OS dialog/IME is not rendered in app chrome.

`index.html`: add viewport-fit=cover; initial pre-React splash uses a two-row
safe-area frame with a separate bottom-right version footer and the original
splash content. Inline initial styles mirror frame sizing and version color/
font; the Vite `transformIndexHtml` hook in `vite.config.ts` replaces a
unique static build-token exactly once with formatVersion(stamped metadata)
for both dev and production; fail if absent/duplicated, and ensure the token
cannot survive built HTML. No unstamped value ever appears to a user. React
replaces the initial DOM atomically, leaving exactly one footer.

Native Android: retain MainActivity.enableEdgeToEdge() and target 36 (opt-out
is not available on Android 16). In MainActivity.kt after super.onCreate,
install a ViewCompat WindowInsetsCompat listener on the activity's
android.R.id.content view. Preserve its initial padding, add the current
systemBars() | displayCutout() inset on each corresponding side, and request
insets on attachment. Return a WindowInsetsCompat.Builder(insets) with
only those handled insets set to Insets.NONE (including ignoring visibility),
preserving IME/other types for Tauri/WebView. This physically bounds the WebView
on older engines that do not expose CSS env values, while the web frame handles
non-zero safe-area insets when operating in browser/PWA. Do not apply the same
inset again: verify native content bounds plus CSS padding do not double it.
Keep existing native back handling; verify predictive-back behavior on API 36,
gesture and 3-button navigation. Set activity adjustResize if required to make
IME behavior deterministic; the chosen acceptance is that when IME changes
visual viewport, the focused input remains reachable and footer moves into the
visible area or resumes immediately on IME dismissal, without permanently
obscuring app controls.

### VB-P.1.3 — Authoritative metadata and store ordering

`version.txt` remains canonical, stamp-version.mjs remains sole writer and
minor heartbeat, epoch BUILD is padded to five digits. Preserve release
lock/resume and same stamp across all artifacts. No rerunning an old version
for changed source. Add `scripts/verify-build-metadata.mjs` (Node, no extra
runtime dependency): require exact equality among version.txt, version.json
(version plus derived base and build), package.json version, both package-lock
root versions, Tauri version, Cargo package version, Tauri identifier and
Android applicationId/namespace, version.json packageName, Tauri explicit
versionCode and version.json code. Check versionCode formula MAJOR*100000+MINOR,
positive <= 2100000000, and autoIncrementVersionCode=false. Also check appx
Identity version MAJOR.MINOR.0.0 if present. On mismatch fail with file/field
identification. Run before Vite/dev compilation (Vite config), on pre-build
gate, and on canonical release test stage; no duplicate stamps. Keep build
date and installer code internal. Gradle release metadata must be present
and match version.json; remove fallback release versionName/code/filename
defaults (debug and release use the same stamped metadata). At release signing
verify actual APK and bundle identity/version; comparing source only is
insufficient.

Existing base v3.4 metadata has code 300004 and identity mba.robin.helloword.
Before Play submission compare the signed bundle code with the highest
already-used versionCode for that exact package across all Play tracks.
No invented value and no identifier change/new signing identity. If a
higher historical code exists, retain MAJOR.MINOR.BUILD convention and do
not silently change global CC2 numeric formula or publish a downgrade;
record actual Play history and return only the Play code allocation exception
to the operator for signoff. All local builds/tests for the new release still
proceed; Play submission remains unverified until monotonicity is proved.

### VB-P.1.4 — Android Play qualification

Verified baseline: compileSdk=targetSdk=36, minSdk=24, AGP 8.11.0, NDK default
27.0.12077973, Rust per-target max/common page-size=16384 for all four ABIs,
native debugSymbolLevel FULL, and Android symbols script already verifies the
main app library. Keep SDK/AGP, existing NDK and Rust target flags; source
configuration is not proof of packaged native libraries. Pin matching
ndkVersion in Gradle, retain NDK_HOME in release driver, use Android build
tools 36.1.0 (or installed newer compatible build-tools for verification),
upgrade the direct Material dependency from 1.12.0 to stable 1.13.0 per
operator's compliance requirement; retain existing signing and all four ABIs.
Explicitly use uncompressed JNI libs (`packaging.jniLibs.useLegacyPackaging =
false`). Align C/C++ through NDK r27 flexible page-size settings
(`ANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON` when building CMake native code and
`APP_SUPPORT_FLEXIBLE_PAGE_SIZES := true` for any ndk-build invocation)
and linker flags where applicable; do not assume Rust flags change
prebuilt third-party .so files. Replace or rebuild any dependency that fails
ELF checking, not the app's package identity. No opt-out or compatibility-mode
waiver.

Add `scripts/verify-android-play.py` with CLI arguments
`--apk PATH --aab PATH --version-json PATH --build-tools DIR --bundletool PATH
--receipt PATH`; local work in the existing project build/intermediates
directory, no external /tmp. Validate successful bundletool validate, dump
config output includes PAGE_ALIGNMENT_16K, base manifest package/versionName/
versionCode/targetSdkVersion match metadata and >=36. Verify APK signature via
apksigner and APK badging; verify signed AAB via jarsigner and inspect signer
fingerprint against the authorized upload certificate (self-signed trust-chain
warnings alone are not source of identity). Verify every packaged .so in APK
and all AAB module lib/ABI entries: readelf -lW each ELF, >=0x4000 and
power-of-two p_align for every PT_LOAD, p_offset congruent to p_vaddr modulo
p_align, at least one PT_LOAD; reject missing expected app library/ABIs,
malformed entries or inspection failures. Use zipalign -c -P 16 -v 4 on
the standalone APK and bundletool-generated APK splits containing uncompressed
native libs. Generate APK splits with bundletool in a project-local build
subdirectory using an authorized test key (not for shipment), verify all
relevant split files and inspect native library contents. Validate signed
production APK before any AAB upload. Write a machine-readable receipt keyed
by source commit/version and SHA-256 of exact APK/AAB, tools, each ELF/split
result, target/identity/signing match; no pass receipt if a check failed.
The release driver runs this validator as the final Android-release action
before marking stage complete, and artifact collector rechecks receipt and
hashes. Existing package-android-symbols.sh remains mandatory, application
DWARF coverage retained; deliver ZIP next to standalone APK (APK never
zipped) and AAB.

API 36 device test: install signed APK first on an Android API 36 16KB
emulator/device (adb shell getconf PAGE_SIZE must return 16384) and one
4KB device; launch, navigate, open reader and Office, play/stop audio and
rotate, exercise back, keyboard, unfolded/folded, system nav modes.
Verify no startup/native linker crash or compatibility-mode dialog.
Repeat install via bundletool-generated device splits. Play Console app
bundle explorer/delivery checks and explicit Play acceptance are distinct
from local static and runtime qualification; record actual outcome rather
than assert store acceptance. Official sources: https://developer.android.com/guide/practices/page-sizes ;
https://developer.android.com/about/versions/16/behavior-changes-16 ;
https://developer.android.com/develop/ui/views/layout/webapps/understand-window-insets ;
https://support.google.com/googleplay/android-developer/answer/11926878 .

### VB-P.1.5 — Regression rubric, release workflow and work ownership

VB-P.01 (metadata, scripts, source pack import contract): separate GLM coder
owns version-chrome/buildMetadata.ts, index.ts, scripts/verify-build-metadata.mjs,
vite.config.ts metadata hook, scripts/pre-build-gate.mjs and metadata tests.
Regression tests under tests/version-build-metadata.test.ts exercise real
v3.4.55531 metadata and multiple valid stamped values including a leading-zero
BUILD; reject invalid/mismatched base/build/formula/package/manifests and ensure
format never includes versionCode. No write to canonical version inputs except
existing stamper. Test metadata fixture copies are inside project test
workspace, never production.
VB-P.02 (UI): separate coder owns other version-chrome files, App.tsx,
main.tsx, index.html, styles.css, SplashScreen.tsx; dependency VB-P.01 public
contract. Tests no hidden/overlaid/clipped version, no duplicate footer in
any root route, and copyright wraps safely. Preserve About version metadata.
VB-P.03 (Play): separate coder owns MainActivity.kt, app/build.gradle.kts,
Android manifest as required by IME contract, scripts/verify-android-play.py,
release-state Android action, tests/verify-android-play.test.py. Fixture
tests inside project exercise good/bad 16KB vs 4KB LOAD alignment, missing
ABI, invalid receipt/hash, wrong target/version/identity, misalignment
and failed signature; no mocked pass published as device evidence.
VB-P.04 (release archive / test): integrate browser regression in
tests/version-chrome.browser.mjs using Playwright Chromium (pin Playwright
1.62.1 devDependency and lockfile; npm run test:version-chrome), start Vite
preview against the real built corpus. Matrix: 320x568, 360x800, 412x915,
600x750, 768x1024, 844x390, 800x600, 1280x720, 1920x1080;
rail expanded/collapsed, simulated bottom/right safe areas of 0/24/48 CSS px,
portrait/landscape and zoom 200%; cover app navigation every route, initial
splash, early About, share landing, error/retry, loading, player visible,
tray open, update chip, diagnostics floating/docked/popped-out, guide,
modal, keyboard. Use bounding rect assertions for version and chrome content
non-overlap, horizontal containment, label text, computed font >=12px at
default scale, and visible elements via elementFromPoint; nav activation
and last controls must remain reachable. Attach screenshots and test results
from the real UI; fixture-only tests are supplemental. Add rubric rows to
DOCS/TEST_RUBRIC.md after signoff. Run browser suite after the web stage
compiles and before web-deploy. Run existing npm test as before.
VB-P.05 (all-platform release and evidence): orchestrator runs ./build_all.sh
on the clean signed-checklist source through existing host-aware
scripts/release-state.mjs: test, web, web-deploy, Linux deb/AppImage, Windows
cross NSIS, native Windows MSI/MSIX, Android production APK/AAB, symbols,
collect. Do not add an unplanned macOS target or debug APK. Resume frozen
release on the Windows host with matching commit and input hashes; no
per-platform stamping. Preserve web deploy destination
sanctissimissa.surge.sh and verify served version label matches stamped
release; local signing/Play gates condition Android upload only, not the
independent web platform. Record absent toolchains/hosts honestly and use
existing partial inventory, do not claim completion without evidence.
Collect all new filenames under the real tracked project-root
`dist/<MAJOR.MINOR.BUILD>/` using the existing collector and manifest
logic; historical flat artifacts remain in place, no deletion. Keep
`dist/` real, use relative `dist/latest -> <MAJOR.MINOR.BUILD>`
updated only after strict coherent collection; a symlink called dist to its
own child is recursive and cannot coexist with the required directory.
Update collector, pre-build gate, release-state's rubric-run path only as
needed, and all directly affected collector tests and manifest lookup
consumers to use this version directory; keep dist-web as disposable
Tauri frontend input (not a persisted release archive). Use dated
~/outbox/sanctissimissa/ preservation for replaced material; do not overwrite
prior version artifacts or move APK into a ZIP. New release note and
JSON/XML/hash manifest remain versioned. Supply the VB-P reusable component
pack as a separate downloadable ZIP with exact component source and tests.
Publish source commit to existing master, publish the built artifact set
through established release mechanism only after verification; no fabricated
store upload, no fake native artifacts. kW figures are workstation draw
estimates only, not schedule or energy consumption.

Architecture-only amendment; pending explicit signoff before CHECKLIST,
rubric, any component code, dependency changes, builds, uploads or deployment.

## L. Release repair, build-only profile, configuration registry and billing build-out (operator request 2026-12-16; pending signoff)

| Metadata | Value |
|---|---|
| Document ID | `DOCS/ARCHITECTURE.md` §L, amendment L.1 |
| Project / package | SanctissiMissa Lite / `mba.robin.helloword` |
| Schema version | ARCHITECTURE.md schema 2 (same document schema as §K and VB-P) |
| Revision | parent `4f2c373` = `beafe9b` + signed §K (`9ce1553`) + VB-P proposal (`ec3af16`) + four test re-pins; `DOCS/ARCHITECTURE.md` before this amendment `e8ad42fe945fa94da738784294241feebea7cbe44e7903a58de52d2d4a590204` |
| As-of | 2026-12-16 22:53 EST (America/Toronto), 2026-12-17T03:53Z |
| Source of the request | Pack SM-RC-20261216.1 (`SanctissiMissa-Build-DLC/ONE-SHOT.txt`) and the operator's words of 2026-12-16 in the release session |
| Owner / role | Robin L. M. Cheung, MBA / release lead; code is written by coder seats from the derived CHECKLIST only |
| Decision status | PROPOSED. No CHECKLIST row, code, build, deployment or store action is authorized until the operator signs this section in `DOCS/ARCHITECTURE-SIGNOFF.md` |
| Affected platforms | Web/PWA, Linux (deb, AppImage, rpm), Windows (cross EXE, NSIS; native unsigned MSI, MSIX), Android (APK, AAB, native debug symbols), release tooling, corpus |
| Dependencies | Admin-Manual CC2, CC7, CC11, CC12, CC13, CC14; Rule 0a sign-off stops; the signed Lite publication target (2026-12-11); signed §K (2026-12-16); pack SM-RC-20261216.1 |
| Rollback | Each clause is one commit. Reverting a clause's commit restores the prior behaviour; no clause migrates user data. The corpus rebuild is reverted by restoring the preserved `missal-pre-directive-fix-*.db` |
| Approval references | `DOCS/ARCHITECTURE-SIGNOFF.md` (entry to be added on sign-off); ledger entries "Lite publication target — 2026-12-11" and "Persistent subway header — 2026-12-16" |

### L.0 Observed state and relation to VB-P

Observed on master `4f2c373`: the Play Console rejected bundle 300002 for a version code below the installed 2079002, Billing Client 7.1.1, and missing native symbols. `scripts/stamp-version.mjs` computes `MAJOR * 100000 + MINOR`. `com.revenuecat.purchases:purchases:8.11.0` depends on Billing Client 7.1.1. `scripts/release-state.mjs` always runs `web-deploy` third and has no build-only profile. `scripts/collect-artifacts.mjs` writes flat into `dist/`. Three responsory rows store `&Gloria` literally because an `s///` transform injects it after the resolver has run, and Perl replacement escapes such as `9 \u\1.` survive as visible text in about a dozen rows. The billing code is complete but its operations were never done: RevenueCat holds the catalogue on the Test Store app only, there is no Google Play app, and the bookstore service was never deployed.

VB-P (above) is a separate proposal of the same day and stays PROPOSED except where this section says otherwise:

| VB-P clause | Relation to §L |
|---|---|
| VB-P.1.3 "Check versionCode formula MAJOR*100000+MINOR … return only the Play code allocation exception to the operator for signoff" | The exception is returned here. §L.4 is that exception; signing §L signs the formula `MAJOR * 1000000 + MINOR` |
| VB-P.1.5 `dist/<MAJOR.MINOR.BUILD>/` and `dist/latest` | Superseded by §L.2: CC12's literal `dist/v<MAJOR.MINOR.BUILD>/` plus one root link per artifact, and `dist/latest` after strict collection only |
| VB-P.1.5 "Preserve web deploy destination sanctissimissa.surge.sh" | Superseded. The signed Lite publication target (2026-12-11) makes `lite.sanctissimissa.com` the only destination, and §L.1 removes deployment from this release altogether |
| VB-P.1.4 explicit `useLegacyPackaging = false` and a pinned `ndkVersion` | Taken into §L.5 |
| VB-P.1.1, VB-P.1.2, the rest of VB-P.1.3, the rest of VB-P.1.4, the Playwright matrix and the device rows | Not executed by stanza L. When VB-P is signed, its checklist derives against this section and uses `MAJOR * 1000000 + MINOR` |

### L.1 Release profiles (`scripts/release-state.mjs`, `scripts/release-state.d.mts`, `scripts/deploy-web.mjs`)

**Current:** ten stages always; `web-deploy` publishes to Surge on every run.

**Proposed:**

- `ReleaseState` gains optional `profile`. Closed set: `'default' | 'build-only'`. Absent means `'default'`, so every existing state belongs to the default profile.
- `RELEASE_PROFILES` is the single source of required stages. `default`: `test, web, web-deploy, linux, windows, windows-msi, windows-msix, android-release, symbols, collect` (ten). `build-only`: the same list without `web-deploy` (nine). `STAGE_ORDER` stays the canonical order.
- `requiredStages(lock)` returns the profile's list. The stage loop, the pending calculation, the `collect` precondition and `readLock` all use it. No other code decides which stages a release needs.
- `readLock` rejects a state whose `profile` is outside the closed set, that records a stage outside its profile's list, or that records `collect` without every required stage.
- CLI: new orthogonal flag `--build-only`. Accepted forms: no mode flag, or exactly one of `--restart`, `--clean-only`, `--resume-only`; each may add `--build-only`. Any other argument exits 1 with `❌ Unknown option: <argument>`. `--help` lists both profiles' stage lists and no longer mentions `android-debug`.
- A fresh release records the requested profile in the `stampPending` predecessor and in the final state. `markStageComplete`, interruption receipts, the terminal archive and every resume carry it unchanged.
- Cross-profile resume: when a state exists and `--restart` is absent, a state profile different from the requested profile exits 1 with `❌ Release state belongs to the <state profile> profile and this invocation requests <requested profile>. Resume with the same --build-only flag, or use --restart.` The state file is not touched.
- `runReleaseStage` throws `Stage <name> is not part of the <profile> profile` for a stage outside `requiredStages(lock)`. `web-deploy` is therefore never run, never marked complete and never simulated under `build-only`.
- Every child the driver starts (stamp and stages) receives `SANCTISSIMISSA_RELEASE_PROFILE=<profile>`.
- `scripts/deploy-web.mjs` exits 1 with `❌ Publication is disabled for a build-only release; nothing was deployed.` when `SANCTISSIMISSA_RELEASE_PROFILE` is `build-only`, before it reads `index.html`, writes `200.html` or looks for the Surge CLI. The default profile is unchanged and still publishes only to `lite.sanctissimissa.com`.
- The pending hint prints the invocation's own flags, for example `npm run build:release -- --build-only --resume-only`.
- Terminal state is archived to `dist/v<version>/rubric-runs/sanctissimissa-v<version>-release-state.json`.

**Failure paths:** a failed stage throws and leaves the state without that stage; exit 2 means required stages remain on another host; a pending stamp still fails closed.

**Acceptance example:** with injected runners, `main(['node','t','--build-only','--restart'], {platform:'linux'})` runs `stamp` once, then `test, web, linux, windows, android-release, symbols`, never `web-deploy`, and returns 2; a following `--build-only --resume-only` on `win32` adds `windows-msi, windows-msix`; a following `--build-only --resume-only` on `linux` adds only `collect` and returns 0; `--resume-only` without the flag on that state exits 1.

### L.2 Archive layout (`scripts/collect-artifacts.mjs`, `scripts/pre-build-gate.mjs`, `.gitignore`, `.gitattributes`)

**Current:** the collector copies outputs into flat `dist/`, builds the web ZIP in a throw-away directory under `src-tauri/target/collector`, and archives state under `dist/rubric-runs/`.

**Proposed:**

- `ARCHIVE_DIR = <root>/dist/v<VERSION>` with `VERSION` read verbatim from `version.json.version`; `PREFIX = sanctissimissa-v<VERSION>`. Every real file is `<ARCHIVE_DIR>/<PREFIX>-…`.
- The web ZIP is written by `zip -X -r` with its final path and name from `dist-web/` as the working directory; on a host without `zip`, by `Compress-Archive` to the same path. The collector's temporary directory is removed.
- Strict collection: after every artifact is validated, each gets one relative link `dist/<filename>` whose target is `v<VERSION>/<filename>`. Then `dist/latest` is created or moved to `v<VERSION>` only when `VERSION` is numerically at least the version `latest` names today. A later older build never moves a link back.
- Partial collection (`--partial` or `RELEASE_PARTIAL=1`): real files are placed, the manifest says `partial`, and no root link and no `latest` is created or changed.
- If `dist/latest` exists as a real file or directory, collection fails with `dist/latest is a real <type>; it is never replaced`. Earlier version directories and the existing flat files are never moved or deleted.
- The APK is always standalone and is never placed inside any ZIP.
- `scripts/pre-build-gate.mjs` fails when `dist/v<version>/` already holds an entry starting `sanctissimissa-v<version>-`.
- Manifest (`mba.robin.release-manifest.v1`) gains `profile`, `archive: { directory: 'dist/v<VERSION>', latest: 'dist/latest' }`, `windows_signing: 'unsigned'`, and under `build-only` `deployment: { status: 'out-of-scope', note: 'build-only release: nothing was deployed' }`. Each artifact gains `link`. `windows_package_signatures_verified` is `false`. The XML manifest carries `<archive …/>`, `<deployment status="out-of-scope"/>` and `<windows_signing>unsigned</windows_signing>`.
- Git: the artifact commit contains text, links and logs only. `.gitignore`'s temporary Forgejo-LFS-outage block gains `dist/v*/*.apk`, `.aab`, `.AppImage`, `.deb`, `.rpm`, `.zip`, `.exe`, `.msi` and `.msix`. `.gitattributes` gains `dist/**/*.rpm`.

**Known tool limitation (reported, CC12 rule 3):** Tauri's bundler and Gradle write into toolchain directories and accept no output-directory setting, so the collector is the single authority that places a deliverable at its final path.

### L.3 Deliverable matrix

Twelve payloads: `web-pwa.zip`, `linux-amd64.deb`, `linux-amd64.AppImage`, `linux-amd64.rpm`, `windows-x64-standalone.exe`, `windows-x64-setup.exe`, `windows-x64-native-standalone.exe`, `windows-x64.msi`, `windows-x64.msix`, `android-universal-release.apk`, `android-universal-release.aab`, `android-native-debug-symbols.zip`, all prefixed `sanctissimissa-v<VERSION>-`. Stage `linux` runs `npm exec -- tauri build --bundles deb,appimage,rpm --ci`. `src-tauri/tauri.conf.json` `bundle.targets` is `["deb","appimage","rpm","nsis"]`. The rpm source is the single file under `src-tauri/target/release/bundle/rpm` whose name ends `.rpm` and contains the version.

### L.4 Version code and build metadata (`scripts/stamp-version.mjs`, `scripts/verify-build-metadata.mjs` new, `BUILD_INSTRUCTIONS.md`)

**Current:** `versionCode = MAJOR * 100000 + MINOR`, which gives 300004 for 3.4.55531.

**Proposed:**

- `versionCode = MAJOR * 1000000 + MINOR`. 3.4 → 3000004, 3.5 → 3000005, 3.6 → 3000006. 3000005 is above 2079002 and 2133612.
- The stamper exports `parseVersion`, `computeVersionCode`, `versionCodeFloor` and `assertReleaseVersionCode`, and runs its file writes only when executed directly.
- `versionCodeFloor(prior)` is the maximum of `HIGHEST_KNOWN_PLAY_VERSION_CODE = 2133612`, the `versionCode` recorded in the previous `version.json`, and `computeVersionCode(prior.major, prior.minor)`.
- `assertReleaseVersionCode(code, floor)` throws unless `code` is a safe integer, positive, at most `2100000000`, and greater than `floor`. The error names both numbers and says: raise MAJOR as an operator milestone and record the Play high-water evidence.
- `MAJOR`, `MINOR` and `BUILD` must be non-negative safe integers; `MINOR` stays below 100000. Every check runs before the first file is written. All files of one stamp carry one version; an interrupted write never leaves two different versions behind.
- `version.json` gains `versionCodeFormula: "MAJOR*1000000+MINOR"`, `versionCodeFloor` (the number compared) and `playHighWater: { code: 2133612, status: "UNVERIFIED", evidence: ["Play Console closed-testing report 2026-12-16: 2079002 installed, 300002 rejected", "historical build 2133612, upload unverified"] }`.
- `scripts/verify-build-metadata.mjs` requires exact agreement of `version.txt`, `version.json`, `package.json`, both `package-lock.json` root versions, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, the Tauri identifier, `version.json.packageName`, the Tauri `versionCode` and the formula `MAJOR * 1000000 + MINOR`, and `Package.appxmanifest` `MAJOR.MINOR.0.0`. It exits 1 naming the first file and field that disagree. The `test` stage runs it before `npm test`.
- A resume keeps the same code. The Play maximum is UNVERIFIED until read in the Play Console; it does not block local builds.

### L.5 RevenueCat 9.29.1 and Android packaging (`app/build.gradle.kts`, `CommercePlugin.kt`, `commerce.rs`, `entitlements/{play,purchases,index}.ts`)

**Current:** `purchases:8.11.0` → Billing Client 7.1.1; a pending purchase is reported as a completed one.

**Proposed:**

- `implementation("com.revenuecat.purchases:purchases:9.29.1")`. Verified from the published artifact: Billing Client 8.0.0, `minSdkVersion` 21, Java 8 class files, no native library, and every signature the plugin calls. If the Kotlin 1.9.25 compiler rejects its metadata, `org.jetbrains.kotlin:kotlin-gradle-plugin` becomes `2.0.21` in `src-tauri/gen/android/build.gradle.kts`; nothing else changes there.
- `app/build.gradle.kts` pins `ndkVersion = "27.0.12077973"` and sets `packaging { jniLibs { useLegacyPackaging = false } }`.
- `CommercePlugin.kt`: `PurchaseDto` gains `pending`, true when `storeTransaction.purchaseState == PurchaseState.PENDING`; the plugin reply carries `pending`. Each invocation settles once: a second callback for the same invocation is ignored.
- `commerce.rs`: `CommercePurchaseResponse` gains `pending: bool`.
- TypeScript: `PlayPurchaseResult` and `PurchaseController.purchase()` gain `pending`; the web adapter reports `pending: false`.
- The Play bridge reads only `VITE_REVENUECAT_ANDROID_API_KEY` and uses it only when it starts with `goog_`. `VITE_REVENUECAT_API_KEY` is no longer read anywhere, so it is no longer a build input. Settings follow the resolved channel, never a key.

### L.6 Purchase guard (`entitlements/index.ts`, `src/ui/library/BookstoreView.tsx`)

**Current:** `purchaseAndReconcile` calls the store first; Buy is enabled whenever a price is loaded.

**Proposed:** `EntitlementController.canPurchase` is true only when the channel is not `disabled`, the bookstore API URL is configured and at least one verification key is present. `purchaseAndReconcile` returns `false` before calling the store when `canPurchase` is false and sets `Purchase verification is unavailable in this build.` A pending purchase returns `false` with `Purchase is pending with the store. Access begins when payment completes.` and is never reconciled as success. In `BookstoreView.tsx` every Buy button is `disabled` unless `canPurchase`, and the text `Purchase verification is unavailable in this build.` is shown in its place. No charge can occur without a configured verification path.

### L.7 Configuration registry and provisioning (`scripts/provision-secrets.mjs`, `.env.example`)

**Current:** variable names exist; no definition of which key is public, where values live, or how they reach the build.

**Proposed: closed registry. No build-time value exists outside this table.**

| `.env` key | Form | Admin-Manual record | Materialized as | Consumer | Required when |
|---|---|---|---|---|---|
| `SAM_REVENUECAT_CREDENTIALS` | pointer | `CREDENTIALS/RevenueCat/SanctissiMissa/credentials.env` | `.env.local`: `VITE_REVENUECAT_ANDROID_API_KEY` ← `VITE_REVENUECAT_ANDROID_PUBLIC_KEY`; `VITE_REVENUECAT_WEB_API_KEY` ← `VITE_REVENUECAT_PUBLIC_KEY` | Play bridge, web adapter | channel `play`, channel `web` |
| `SAM_BUILD_CREDENTIALS` | pointer | `CREDENTIALS/SanctissiMissa/client-build.env` | `.env.local`: `VITE_COMMERCE_CHANNEL`, `VITE_BOOKSTORE_API_URL`, `VITE_BOOKSTORE_PUBLIC_KEYS_JSON`, verbatim | channel gate, bookstore API, license verification | always |
| `SAM_KEYSTORE_PROPERTIES` | pointer | `CREDENTIALS/PlayStore/keystore.properties` | `src-tauri/gen/android/keystore.properties`, mode 0600 | Android release signing | always |
| `OPENROUTER_API_KEY` | exported value | `CREDENTIALS/OpenRouter/credentials.env` | `.env.local`: `VITE_OPENROUTER_API_KEY` | hosted Companion | always |
| `SAM_APP_NAME`, `SAM_APP_URL` | identity | fallbacks in the script | `.env.local` | app identity | always |

- `provision-secrets.mjs` gains mode `kv` and exports `selectKvValues(text, map)`, which returns only the mapped keys of a `KEY=VALUE` file. The whitelist is the five `VITE_` names above. Every other key in those files is ignored and never written.
- Fail-closed rule: after materialization, an effective `VITE_COMMERCE_CHANNEL` of `play` without a `VITE_REVENUECAT_ANDROID_API_KEY` starting `goog_` exits 1 with `VITE_COMMERCE_CHANNEL=play requires a Google Play public SDK key (goog_…) from SAM_REVENUECAT_CREDENTIALS`. This runs inside the stamp, before any version is consumed.
- Logs print key names only. `.env.example` carries exactly these pointers with a comment for each stating why it is needed and how it is used. `.env` keeps its existing values; only pointer lines are added.
- Live RevenueCat values are read through the RevenueCat MCP (OAuth) and then recorded in Admin-Manual; a file is never the first place asked.

### L.8 Frozen environment (`release-state.mjs`, `collect-artifacts.mjs`, `sanctissimissa-v1.40.21223-windows-native-20260913.ps1`)

`inputHashes` gains `.env.local` (`sha256`, or `absent`). A non-fixture run executes `node scripts/provision-secrets.mjs` on every start before the lock comparison, so each host proves it resolved the same effective Vite environment. The collector and the PowerShell script compare all three inputs.

### L.9 Corpus directive resolution (`scripts/do-parse.mjs`, `scripts/ingest-corpus.mjs`, `scripts/audit-directives.mjs` new, `tests/ingest.test.ts`)

**Current:** a directive injected by an `s///` replacement is stored unresolved; Perl replacement escapes are stored as text.

**Proposed:**

- `applyTransform` expands a replacement the way Perl does: `\n`, `\t`, `\\`, `\/`; `\u` and `\l` change the next character; `\U`…`\E` and `\L`…`\E` change a span; `\1`–`\9` and `$1`–`$9` are capture groups; `\$` is a dollar sign; any other `\c` is `c`.
- The per-line resolution loop is shared. The output of an include that carried a transform is resolved again with the include's own file and section and one level deeper, so a directive a replacement injects is expanded the same way a written one is.
- Everything else is preserved verbatim: `!*&Hook` skip controls, `!!` and `!` controls, `![…]` markers and placeholders, the underscored engine functions and `&special(…)`, `&psalm(n,a,b)` in Office-of-the-Dead blocks, bare `Gloria` in `Rule` sections, prose ampersands and HTML entities.
- Expected delta, from an in-memory emulation over every section containing an include (9,229): 21 rows change, in three classes — 6 injected-directive rows (`Commune/C12#Responsory3`, `Sancti/07-02o#Responsory8`, `Horas/Sancti/07-02o#Responsory8`, Latin and English; `&Gloria` becomes the two-line Gloria Patri), 9 case or back-reference rows, 6 other-escape rows. Of the 18 rows that contain a backslash today, at most the three `Commune/C12`, `C12A`, `C12N` `#Special Completorium` rows may still contain one.
- `scripts/audit-directives.mjs` reads a database read-only, classifies every directive-like line by grammar and by whether the Office engine can display its section, lists the rows that differ from a compared database, and exits 1 when an engine-displayed section holds a directive line or a backslash row outside those three.
- `corpus_meta` gains `resolver_sha`, the SHA-256 prefix of `scripts/do-parse.mjs`. Files and sections stay 2,893 and 36,037.
- Anchors: six rows gain one line. An annotation on a later line of those rows is repaired by the signed K.3 quote rule; nothing is deleted.

### L.10 Release notes and manifests (`DOCS/CHANGELOG.md`, `scripts/collect-artifacts.mjs`)

`readChangeNotes` matches `## v<full version>` first and then `## v<MAJOR.MINOR>`, so notes are written per MINOR before the stamp. The section for this release is `## v3.5 — 2026-12-16`, in Canadian English, for verified changes only. The splash motto stays `AD MAJOREM GLORIAM DEI`. No Gloria claim appears unless §L.9 passes its audit.

### L.11 Lite default app URL (`src/core/chat/resolve.ts`)

The fallback app URL at `resolve.ts:160` becomes `https://lite.sanctissimissa.com`. Nothing executable in Lite names the predecessor's address.

### L.12 Artifact commit policy

Text, links and logs are committed after the final strict collection, in a commit separate from the stamp commit. Binaries stay as local bytes because every payload is above GitHub's 100 MB limit or LFS-patterned, CC13 forbids GitHub LFS, and the Forgejo LFS host is down by standing notice.

### L.13 Evidence and reports

Evidence lives in `dist/rubric-runs/SM-RC-20261216.1/` before the stamp and in `dist/v<version>/rubric-runs/` after it. Handback documents: `DOCS/HANDOFF-windows-native-v<version>-<UTC>.md`, `DOCS/HANDOFF-linux-resume-v<version>-<UTC>.md`, `DOCS/RELEASE-REPORT-SM-RC-20261216.1.md`.

### L.14 Unsigned Windows packaging (`sanctissimissa-v1.40.21223-windows-native-20260913.ps1`, `BUILD_INSTRUCTIONS.md`)

**Current:** the script requires `SAM_WINDOWS_CERTIFICATE_THUMBPRINT`, `SAM_WINDOWS_TIMESTAMP_URL`, `SAM_MS_STORE_IDENTITY_NAME`, `SAM_MS_STORE_PUBLISHER`, a certificate with a private key, and SignTool.

**Proposed:** all of that is removed. The MSI is built without signing keys; the MSIX is packed with MakeAppx only. `Assert-PackageIdentity` compares `Identity/@Name` with `version.json.packageName`, the architecture `x64`, and the version `MAJOR.MINOR.0.0`, and records the manifest's publisher in the receipt. The receipt gains `signing: 'unsigned'` and has `verification.signatures = $false`. The collector accepts a native Windows receipt only with `signing === 'unsigned'` and `signatures === false`. Store acceptance remains unverified and is the operator's.

### L.15 Billing build-out (lead, through the RevenueCat MCP, `gcloud`, Proxmox and nginx-ui)

**Current:** code complete; operations absent.

| Step | System | Change | Verification |
|---|---|---|---|
| R-A | RevenueCat `proja6953637` | Create app `SanctissiMissa Lite (Google Play)`, type `play_store`, package `mba.robin.helloword`; read its production `goog_` key; create the 80 catalogue products on it with the same `store_identifier`, `type` and `display_name` (subscriptions as `<store_identifier>:monthly` and `:annual`); attach each to the entitlements and packages its Test Store twin has; leave `default` and its three generic products alone | 80 products; each of the 70 entitlements has a Play product; every package of `companion_unlock` and `bookstore` has its Play product; consumable flags identical |
| R-B | Google Cloud, RevenueCat, Play Console | With the signed-in `gcloud`: enable the Android Publisher API, create service account `revenuecat-play@<project>.iam.gserviceaccount.com`, mint a JSON key into `CREDENTIALS/PlayStore/`; load it into the RevenueCat app; invite it in Play Console for `mba.robin.helloword` with "View app information and download bulk reports", "Financial data", "Manage orders and subscriptions" | `get-app` shows the credentials configured; `validate-app-credentials` passes |
| R-C | Play Console, through RevenueCat | Create the 80 products and two subscriptions with the prices in `content/library/commerce.seed.json` | every `get-product-store-state` shows the product created |
| R-D | LAN | Mint keys with `npm --prefix services/bookstore run keygen -- --tag 20261216`; record the server environment in `CREDENTIALS/SanctissiMissa/bookstore-server.env` (`REVENUECAT_PROJECT_ID=proja6953637`, `REVENUECAT_SECRET_KEY` = the `sk_…` value now in `.env`, `REVENUECAT_WEBHOOK_AUTH`, both signing pairs, `ALLOWED_ORIGINS=https://lite.sanctissimissa.com,tauri://localhost,http://tauri.localhost,https://tauri.localhost`, `ALLOW_ANONYMOUS_PLAY=true`, `PORT=8787`, `TRUST_PROXY=true`); deploy `services/bookstore` from the signed source commit into a new LXC container on `pve187` with its systemd unit and nightly backup; publish it through nginx-ui as `proxy-bookstore.robin.mba.conf` → `https://bookstore.robin.mba`; register the RevenueCat webhook | `GET /healthz` 200 with `anonymousPlayEnabled: true`; `GET /v1/catalogue` 200 with `publicKeys`; `POST /v1/play/verify` with an unknown customer returns an error and no license; `tests/bookstoreE2E.test.ts` passes |
| R-E | Admin-Manual, `.env` | Write `client-build.env` with `VITE_COMMERCE_CHANNEL=play`, `VITE_BOOKSTORE_API_URL=https://bookstore.robin.mba`, `VITE_BOOKSTORE_PUBLIC_KEYS_JSON=<key ring>`; add the three pointer lines to `.env` | `provision-secrets.mjs` materializes all of it into `.env.local` |

Recorded deviation: D-v3-12 names Oracle Cloud as the primary host; no Oracle account exists on record, and every other public service here runs on the LAN behind nginx-ui, so the service runs there. The Play Console invitation is done through the desktop browser if a session exists; otherwise it is the one operator step.

Scope: the pack forbids deploying the product and uploading a build. This clause deploys one backend and changes live RevenueCat, Google Cloud and Play Console configuration on the operator's instruction of 2026-12-16. The web app is not deployed and no build is uploaded.

### L.16 Operator verification protocol (not CHECKLIST tasks)

- Native Windows: after a reboot, follow `DOCS/HANDOFF-windows-native-v<version>-<UTC>.md` at the stamp commit; MSI and MSIX come out unsigned.
- Store acceptance of the unsigned MSIX, and the Play high-water read across all tracks.
- Device rows are out of this release by operator instruction; Android deliverables are the APK, AAB and native debug symbols.

### L.17 Final release set without MSI and MSIX; pricing source (operator directive 2026-12-17)

The operator directed: produce a final release set of every artifact except MSI and MSIX, which need a native Windows boot.

- `scripts/release-state.mjs` gains the orthogonal flag `--without-native-windows`, accepted only together with `--build-only`. It excludes exactly the closed set `windows-msi`, `windows-msix`. Any other exclusion is rejected with `❌ Only windows-msi and windows-msix can be excluded`.
- The state records `excludedStages` (absent means none). `requiredStages(lock)` subtracts it. `readLock` rejects an excluded stage that is outside the closed set or that is recorded as completed. A resume whose exclusion differs from the state's exits 1 like a cross-profile resume. Legacy states exclude nothing.
- With the exclusion, a Linux run completes `test, web, linux, windows, android-release, symbols, collect` and exits 0.
- `scripts/collect-artifacts.mjs` in strict mode accepts the absence of exactly those three native Windows artifacts (`windows-native-standalone`, `windows-msi`, `windows-msix`) when the state excludes the stages, and records them in the manifest as `excluded: [{ id, reason: 'not produced in this release (operator directive 2026-12-17: MSI and MSIX need a native Windows boot)' }]` and in the XML as `<excluded><artifact id="…">reason</artifact></excluded>`. `release_status` stays `release-candidate`. Without the exclusion the collector is unchanged.
- Tests and test builds are prohibited (operator, 2026-12-17). No test file is written or changed for this release. The `build-only` profile does not run the `test` stage: its required stages are `web, linux, windows, windows-msi, windows-msix, android-release, symbols, collect`. `scripts/verify-build-metadata.mjs` runs in the driver after the stamp and at the start of every resume. Every task is verified by reading the changed file against its row and by the real release build.
- Pricing: `content/library/commerce.seed.json`, field `products[].priceUSD`, is the single configurable price source. `DOCS/PRICING.md` lists every product, its identifier, its price and how a price change propagates.

## PT · Bundled published privacy policy (2026-12-17)

| Metadata | Value |
| --- | --- |
| Operator / architecture approval | Robin · direct instruction to include the existing footer-linked policy in commit `sanctissiprivacyterms` |
| Baseline | master `2418c4ce65068a1cdfebc93fbafb3f37eba21212` · v3.4.55531 |
| Task assignment | PT.01 · one implementation seat · no dependencies on stanza L |
| Source / provenance | https://sanctissimissa.online/privacy-policy.html · effective 2026-04-03 · operator's saved HTML (2026-12-16) |
| Scope | Source inclusion and discoverability only; no deployment, version stamp, legal revision, new terms, or billing changes |

The standalone HTML document at `public/privacy-policy.html` preserves the existing published policy, including its effective date and app identifier. Vite copies this public asset verbatim to `dist-web/privacy-policy.html`; Tauri embeds the same frontend output. About → Privacy renders an ordinary outbound link labeled “Privacy Policy” pointing to the canonical URL in `APP_LINKS.privacyPolicy`, without changing routing or navigation. The landing site's existing footer and URL remain unchanged. The supplied publication is not a new determination about analytics, billing, or legal compliance; reconcile its representations separately against actual release behavior before representing them as verified. No terms document was supplied for inclusion.

Acceptance: tracked source is complete HTML; the canonical URL is defined once in the app link registry and rendered in About → Privacy. A regression test asserts the policy title, effective date, identifier, canonical URL, and About link. A real production rebuild must verify `dist-web/privacy-policy.html` exists and matches the tracked file before deployment.

### L.18 Incremental placement, purchase reachability check and library build identifiers (operator directive 2026-12-17)

Observed on release v3.5.58288: every artifact appeared in `dist/` only at the final collection, the packaged Android libraries carry no GNU build identifier, and a purchase would have been possible while the bookstore service's public address was not yet reachable.

- **Incremental placement.** After each build stage other than `collect` completes in a real run, the driver executes `node scripts/collect-artifacts.mjs --partial`. Every finished artifact is therefore placed under `dist/v<version>/` as soon as its stage completes, so the operator can test early and stop a faulty release before it finishes. An incremental placement marks the manifest partial and creates no root link and no `latest`; the final strict collection replaces it. A failed incremental placement is reported with `⚠ incremental placement after <stage> failed: <message>` and does not fail the release. Fixture runs skip it.
- **Purchase reachability check.** `EntitlementController.canPurchaseNow()` returns `true` only when `canPurchase` holds and the bookstore service answered `GET /v1/catalogue` within the last 60 seconds (a successful answer refreshes that time; a failed or throwing call returns `false` and stores nothing). `purchaseAndReconcile` awaits it before the store call; when it is `false` the status is `Purchase verification is unavailable right now. Try again later.` and no charge can occur.
- **Library build identifiers.** The four Android targets in `src-tauri/.cargo/config.toml` pass `-C link-arg=-Wl,--build-id`. Every packaged library therefore carries `.note.gnu.build-id`, equal to the identifier of its unstripped copy in the symbols archive. `scripts/package-android-symbols.sh` fails with `<abi>: GNU build ID is missing` when a library has none.

### L.19 Purchasing on every platform (operator directive 2026-12-17)

Observed on v3.5.58288: the bookstore showed every work as "Coming soon". Three causes: `content/library/editions.json`, `bundles.json`, `offers.json` and `services/bookstore/data/catalog.json` carried placeholder product ids (`prod_confessions`, …) that match no store product; desktop and web builds used the Google Play channel, which sells nothing outside the Android app; and the Web Billing app in RevenueCat had no products.

- **Product identifiers.** Those four files carry the RevenueCat identifiers of `content/library/commerce.seed.json`: `mba.robin.sanctissimissa.iap.book.<editionId>` for editions and `mba.robin.sanctissimissa.iap.bundle.<bundleId>` for bundles. Entitlement keys are unchanged.
- **Channel per platform.** The driver sets `VITE_COMMERCE_CHANNEL=web` for the stages `web`, `linux`, `windows`, `windows-msi` and `windows-msix`, and `play` for `android-release`; a value already in the process environment takes precedence over `.env` files in Vite. Google Play builds keep the compile-time exclusion of web billing code.
- **Web billing catalogue.** The same 80 catalogue products exist on the Web Billing app `app714b760e8a` at the prices of `DOCS/PRICING.md`, attached to the same entitlements and packages.
- **Web billing identifiers.** RevenueCat's Web Billing app rejects product ids that contain hyphens. A Web Billing product id is therefore the app's product id with every hyphen replaced by an underscore (`mba.robin.sanctissimissa.iap.book.confessions_en` for `mba.robin.sanctissimissa.iap.book.confessions-en`); ids without hyphens are identical on both sides. The app keeps its own ids everywhere. `src/core/entitlements/web.ts` converts both ways: `fetchOffers` keys each offer by the app's product id, and `purchase` sends the Web Billing id.
- **No placeholder wording.** No surface shows "Coming soon". A work without a purchasable edition is listed with its title and author only: no action and no status label. The internal state kind `coming-soon` is retained for works without an edition or without a live price.
- **About privacy bullet.** `src/content/about.ts` replaces "No telemetry — No usage analytics or tracking are collected" with "Privacy — Notes, highlights and homily drafts stay on this device; the Privacy Policy describes what each platform handles". The Privacy Policy's analytics sections and the absence of analytics code in this repository are reported to the operator as a contradiction to resolve; this release adds no tracking.

### L.20 Duplicate-build gate and incremental placement (correction 2026-12-17)

Observed on v3.6.58354: after incremental placement put the web and Linux artifacts into `dist/v3.6.58354/`, the duplicate-build gate in `scripts/pre-build-gate.mjs` refused the Windows stage, because it treated every stamped entry in that directory as an earlier build at the same version.

- The gate still fails when `dist/v<version>/` holds a stamped artifact and no release state matches the current version and `HEAD`.
- When `sanctissimissa-release-state.json` has the current version and the current commit as `sourceHead` and is not pending a stamp, an entry is allowed exactly when it is release metadata (`*-release-manifest.json`, `*-release-manifest.xml`, `*-release-notes.md`) or its producing stage is in that state's `completedStages`: `web-pwa.zip` → `web`; `linux-*` → `linux`; `windows-x64-standalone.exe` and `windows-x64-setup.exe` → `windows`; `windows-x64-native-standalone.exe` and `windows-x64.msi` → `windows-msi`; `windows-x64.msix` → `windows-msix`; `android-universal-release.apk` and `.aab` → `android-release`; `android-native-debug-symbols.zip` → `symbols`. Any other stamped entry fails the gate and is listed.
- The gate's advice no longer says `npm run stamp`; it says to start a new release with `bash build_all.sh`.

### L.21 Reading list and catalogue alignment (operator directive 2026-12-17)

The operator asked that every reference offered be enumerated in both the app catalogue and the website's reading list (`https://sanctissimissa.online/#reading-list`), and that anything on the website that the app does not offer be added. The comparison of 2026-12-17 (`dist/rubric-runs/SM-RC-20261216.1/READING-LIST-COMPARISON-*.md`) found 11 items on the website and 61 works in the app: 7 website items were absent from the app, 2 were present only through individual treatises, and 59 app works were absent from the website.

**Added to `content/library/catalogue.seed.json`, `content/library/commerce.seed.json` and the `bookstore` offering:**

| Catalogue id | Title | Edition id | Language | Price (USD) |
|---|---|---|---|---|
| C062 | Clementine Vulgate Bible | `clementine-vulgate-bible-la` | Latin | 2.99 |
| C063 | Roman Martyrology | `roman-martyrology-la-en` | Latin and English | 2.99 |
| C064 | Golden Legend | `golden-legend-la-en` | Latin and English | 2.99 |
| C065 | Rule of Saint Benedict | `rule-of-st-benedict-la-en` | Latin and English | 2.99 |
| C066 | Patrologia Latina | `patrologia-latina-la` | Latin | 9.99 |
| C067 | Latin Library Corpus | `latin-library-corpus-la` | Latin | 9.99 |
| C068 | Acta Sanctorum | `acta-sanctorum-la` | Latin | 9.99 |
| — | Ante-Nicene Fathers (collection) | `collection-ante-nicene-fathers-en` | English | 1.99 |
| — | Nicene and Post-Nicene Fathers (collection) | `collection-nicene-post-nicene-fathers-en` | English | 1.99 |

- Edition ids end in `-la` for Latin works, `-la-en` for bilingual works and `-en` for English works; otherwise the existing slug convention applies.
- Products are `mba.robin.sanctissimissa.iap.book.<editionId>`, non-consumable, with entitlement `reference_<editionId>`, in the `bookstore` offering as package `iap-book-<editionId>`. The two collections group the existing treatises C006–C013 and C014–C016. Every product exists on the Google Play app and on the Web Billing app at the same price.
- These works are catalogue entries without an edition text until their texts are ingested; they are therefore listed, not sold.
- `scripts/library/validate-editions.mjs` expects 68 works.
- `DOCS/READING-LIST.md` enumerates the union of both lists with the app link `https://lite.sanctissimissa.com/#/library/<editionId>` for every work that has an edition, and names the works whose text is not yet packaged. The app opens `#/library/<editionId>` at start; the website source is not in this repository, so its side of the alignment is handed over with that document.

### L.22 Canonical SanctissiMissa service hostname (operator directive 2026-12-17)

**Metadata:** project SanctissiMissa Lite / mba.robin.helloword; operator Robin; architect Codex; baseline master `1c330574a567769f95ae965e00fc569b056b7ec6` (v3.7.58388); prior architecture blob `9aab4bfad91cb45f9f83f232fa388bc102f12d08`; scope: public service routing and configuration SSOT only; user-approved hostname `hg5iggi7gw6k.sanctissimissa.com`; no new feature, product, key, or application release. KStore assignment: L.22-HOST; operator/infra execution, no application coder required.

- The canonical HTTPS service origin is `https://hg5iggi7gw6k.sanctissimissa.com`. This is the machine-facing service endpoint, not the storefront, apex domain, or a new API contract. The opaque label is recorded verbatim so it remains discoverable by operators. The Admin-Manual infrastructure inventory (`DOCS/INFRASTRUCTURE.md`) records the hostname-to-service mapping; `CREDENTIALS/SanctissiMissa/client-build.env` is the single build-time configuration source and sets `VITE_BOOKSTORE_API_URL=https://hg5iggi7gw6k.sanctissimissa.com`; provision-secrets materializes it into the generated `.env.local` without changing any other values. No new hardcoded runtime URL.
- The existing service is recorded in Admin-Manual as `sanctissimissa-bookstore`, pve187 CT 136, `http://192.168.0.136:8787`, with an internal health check previously successful on 2026-12-17. Zoraxy is the public edge on CT 115 (192.168.0.113); add an exact host rule for `hg5iggi7gw6k.sanctissimissa.com` with TLS terminated there and direct upstream `http://192.168.0.136:8787`, rather than via CT 123/nginx-ui. Do not move the existing persistent SQLite state, book packages, keys, or KStore; the same service keeps serving all existing routes. Do not change the apex or wildcard behavior.
- This supersedes the public naming/routing in §L.17 R-D/R-E. Keep `bookstore.robin.mba` as an exact compatibility host rule to the same upstream for existing distributed builds and any registered webhook until verified migration; do not redirect POST requests or retire the alias in this task. Existing webhook path, channel mapping, public signing keys, SKU/entitlement identifiers, and fail-closed purchasing checks are unchanged.
- Operational acceptance is separate from the configuration change: confirm DNS/TLS and externally obtain HTTP 200 with expected JSON from `/healthz` and `/v1/catalogue` on both hostnames, verify public-key ring is unchanged, verify unknown customer cannot obtain a license, verify the actual published web/native client checkout and entitlement/download/restore with a controlled test. New builds source the Admin-Manual env and web UAT occurs first. Do not claim live availability from repository edits alone. No build or release publication in this naming task.



## Gloriacious Omission Redification (GO.1) — 2026-12-17

Metadata: operator-approved feature request, project SanctissiMissa Lite; canonical active all-platform development repository `rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05`, branch `master`, observed base `763068039bfda7739f1bf3296257e42d871fe08d`, package 3.7.58388. The other connected SanctissiMissa repositories at 1.x are historical, not release targets for this request. A separately renamed template derivative was not established by the available repository evidence. Owner: architecture/release; implementation agent: coder (GLM 5.3-equivalent non-reasoning execution where available); review: independent architecture/release verification. Scope: web/Android/desktop shared React surface; no native changes, no version stamp or release claims in source feature commits.

The red omission glyph is a teaching opportunity, not a broken or traversable station. `src/core/liturgy/massSpecials.ts` owns a discriminated reason returned by `gloriaOmissionReason(ctx)`: null for Gloria present; otherwise exactly one of explicit omission, Requiem, Advent, Lent, Pre-Lent, or ordinary feria. `gloriaOmit(ctx)` delegates to this function, preserving current precedence (explicit no Gloria, explicit Gloria, Requiem, sanctoral feast, then temporal season, then Paschaltide and Sunday), with the explicit correction that temporal Septuagesima/Pre-Lent Sundays and ferias omit the Gloria just as the season's traditional rubric requires. The season-specific reason distinguishes Sunday and weekday only as useful; never guess at a feast from calendar month or an absent anchor. The explanation is an authored English short sentence, not a model response. Explicit corpus rule support remains limited to the engine's already supplied rule field; no wider rubrical engine changes in GO.1.

`src/ui/GloriaOmission.tsx` exports a reusable `GloriaOmissionControl` with the exact short reason displayed next to the omission glyph and a real button, activated by mouse, touch, keyboard; a native modal dialog opens with the specific reason first, then the broader 1962 rule, its pastoral meaning and known scope of the app's day selection. The general explanation distinguishes the hymn Gloria in excelsis from Gloria Patri, explains festive Masses and ordinary Sundays outside penitential seasons, ferias/vigils and Requiems, exceptions for feasts and the Holy Thursday / Easter Vigil Masses, and notes that prescribed special/votive formularies have their own rubrics. No false claim of an exhaustive engine or that every Mass in a season omits the hymn. State is per control; Escape and Close dismiss, focus returns to the invoking control; dialog has a labelled heading, viewport-bounded scrollable body, and uses a portal to body so it's not clipped or nested in a reader paragraph. Current reason only is shown in callout; the complete general text is only in dialog. No placeholder AI text area: future Companion follow-up is a separate task, designed to mount within this same dialog with reason + selected day + rule scope, preserving reading position and context.

`src/ui/SubwayMap.tsx` replaces only omitted Gloria row with the shared control, excludes this row from the ordinary station hover flyout and does not call onStation; `src/ui/MapStrip.tsx` replaces only omitted Gloria in both wide route and compact route picker with shared control, preserves route skipping and current step semantics; other omitted stops remain disabled. `src/ui/ReaderView.tsx` passes the shared reason only on `ordo:Kyrie`, with fallback afterText if neither language retains the exact ! Gloria marker. `src/ui/SectionReader.tsx` and `src/ui/BilingualText.tsx` propagate the optional reason to both column and interleaved rendering; exact /^\s*!\s*Gloria\s*$/i only, never Gloria Patri or arbitrary prayers; duplicate identical interleaved marker displays one control, existing line index/annotations preserved. `src/ui/GloriaOmission.css` styles readable rubric-coloured controls, responsive modal, backdrop, focus styles; no new dependency. Existing user text and export remain unchanged. Tests in `tests/massSpecials.test.ts` verify reason/boolean agreement, precedence, Lent/Advent/Pre-Lent, feast, Paschaltide, ordinary Sunday/feria and Requiem. UI manual acceptance requires mouse/touch/keyboard, both maps, reader layouts, close/focus, and active Gloria not affected.

Release: `build_all.sh` delegates to `scripts/release-state.mjs`; web deploy target is `lite.sanctissimissa.com`, not main site. The existing script publishes to Surge; a Zoraxy default static welcome page indicates a serving/routing mismatch, not proof of a successful app deployment. Do not change DNS/host routing without identifying actual active target and access; independently verify host serves the built app/version before claiming release. Preserve versioned artifact conventions and do not upload Google Play bundles before APK verification.


---

## Remote announcements Teflon — RA-1 (2026-12-17)

**Architecture amendment metadata — PENDING OPERATOR SIGNOFF.** This is the finished-product target for RA-1, not a claim that the running v3.4.55531 build contains it. The existing release and its active build worktree are outside the amendment.

| Field | Value |
|---|---|
| Contract ID | SANCTISSIMISSA-RA-1 |
| Revision | 1.0 |
| Date | 2026-12-17 (America/Toronto) |
| Operator | Robin L. M. Cheung |
| Repository | rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05 |
| Source baseline | master @ cebc5d93ca1e2e945eef8661bfade1178e038bf8; version.json v3.4.55531 |
| Isolated execution branch | codex/remote-announcements; draft PR to master, never auto-merge |
| Architectural owner / coder owner | Architect completes this amendment and signoff; KStore assigns each subsequent RA checklist task to GLM 5.3 (or highest available GLM capable of disabling reasoning), reasoning disabled; no coder changes architectural files |
| Inputs | Operator request 2026-12-17: startup popup for urgent upgrades, security issues, cryptographic/signing changes and other notices; shared hosting at sanctissimissa.online; "Go with the telo" / progressive UAT |
| Signoff | Explicit operator approval of this amendment, recorded with the exact architecture SHA-256 in DOCS/ARCHITECTURE-SIGNOFF.md before deriving CHECKLIST.md and DOCS/TEST_RUBRIC.md or writing code |
| Release boundary | Web UAT first, then native device verification and ordinary all-platform release on operator authorization; no production deploy, stamp, signing-key change, Play upload or mutation of the in-flight build from this branch |

### RA-1.1 — Intent, topology and ownership

An operator publishes a static, public HTTPS announcement feed; every subsequent launch of a compatible SanctissiMissa client checks it asynchronously and shows applicable notices. Notification publication is independent of app releases, and the client needs no account, token, analytics, backend database, Web Push permission, background service, or network connection for Mass/Office access. This is a launch/foreground advisory mechanism, not a promise of delivery to an app that is closed or offline. Categories include security and changes to signing (including post-quantum signing); category never determines severity. No remote announcement grants entitlements, changes keys, runs code, disables the app, or installs software. All notices are dismissible, including critical ones. Nothing is sent to the feed except an anonymous HTTP GET; no version, device identifier, or authentication data in its URL or payload.

```mermaid
flowchart LR
  Operator -->|validate then upload static JSON| Host["sanctissimissa.online/announcements.json"]
  Main["src/main.tsx: React entry"] --> App["App: existing independent startup"]
  Main --> View["RemoteAnnouncements.tsx"]
  View --> Config["announcementConfig.ts: app-specific facts"]
  View --> Core["core/announcements: reusable feed and eligibility"]
  Core -->|anonymous HTTPS GET, fail open| Host
  Core --> Storage["app-scoped acknowledgement / snooze"]
  View --> Action["fixed platform update or information destination"]
  View --> User["non-blocking banner or urgent popup"]
```

The reusable module has no SanctissiMissa-specific strings, Tauri dependency, package identifier, endpoint, app version, or asset. It takes a configuration object through React props; other apps adopt it through their own adapter. Share it as a seam for KStore/component-library reuse without creating a new repo or changing any other app in RA-1. The existing PWA self-applying update controller, corpus loading, deep links, navigation, diagnostics, storage and release scripts retain their behavior. The one app integration is a sibling to App and DiagnosticsWindow within React.StrictMode in src/main.tsx, so notices can still appear when the corpus is loading or errors; fetching must not be inserted into App's boot chain.

### RA-1.2 — Entities, wire contract, validation and selection (closed schema v1)

Files and exported signatures:

| File | Symbols and ownership |
|---|---|
| src/core/announcements/types.ts | AnnouncementCategory, AnnouncementSeverity, AnnouncementPlatform, TargetPlatform, AnnouncementAction, Announcement, AnnouncementFeed, NoticeReceipt, AnnouncementConfig |
| src/core/announcements/feed.ts | parseAnnouncementFeed(value: unknown): AnnouncementFeed (throws on invalid root/record/duplicate ID); fetchAnnouncementFeed(url: string, signal: AbortSignal, fetcher?: typeof fetch): Promise<AnnouncementFeed>; compareVersions(a: string, b: string): number |
| src/core/announcements/eligibility.ts | selectAnnouncements(feed: AnnouncementFeed, config: AnnouncementConfig, receipts: Readonly<Record<string, NoticeReceipt>>, now: number): Announcement[]; receiptKey(id: string, revision: number): string; makeReceipt(notice: Announcement, now: number): NoticeReceipt |
| src/core/announcements/receipts.ts | readReceipts(storage: Pick<Storage, 'getItem'>, storageKey: string): Record<string, NoticeReceipt>; writeReceipts(storage: Pick<Storage, 'setItem'>, storageKey: string, receipts: Record<string, NoticeReceipt>): void |
| src/content/announcementConfig.ts | announcementConfig: AnnouncementConfig; app config, version.json, APP_LINKS and existing native-runtime detector; detectAnnouncementPlatform(native: boolean, userAgent: string): AnnouncementPlatform |
| src/ui/RemoteAnnouncements.tsx | default RemoteAnnouncements(props: { config: AnnouncementConfig }): JSX.Element or null; UI lifecycle, display, dismissal and refresh |
| src/ui/remote-announcements.css | Scoped announcement CSS only; imported by RemoteAnnouncements.tsx |
| src/main.tsx | Mount RemoteAnnouncements once with announcementConfig; no other behavior change |
| ops/announcements/announcements.json | Initial valid empty production feed, exactly {"schemaVersion":1,"announcements":[]} |
| ops/announcements/README.md | Operator publication/withdrawal steps, valid complete example records, CORS/cache prerequisites, safe preview workflow, no-notice default |
| scripts/validate-announcements.mjs | CLI validates named file through feed.ts using Node type stripping; process exit 0 for valid, 1 for invalid; no network |
| tests/remoteAnnouncements.test.ts | Node test runner coverage for feed, fetch lifecycle, range, selectors, receipts, platform adapter boundary and source wiring |

Closed sets: AnnouncementCategory = 'security' | 'cryptographic' | 'liturgical' | 'operational' | 'feature' | 'advisory' | 'community'; AnnouncementSeverity = 'info' | 'important' | 'urgent' | 'critical'; AnnouncementPlatform = 'web' | 'android' | 'linux' | 'windows' | 'native-other'; TargetPlatform = AnnouncementPlatform | 'all'; AnnouncementAction = 'none' | 'upgrade' | 'release-info'.

AnnouncementFeed has exactly schemaVersion:number literal 1 and announcements:Announcement[] (0–50 elements). Each Announcement has the following required properties and no others:

| Property | Type and validation |
|---|---|
| id | string, matches ^[a-z0-9][a-z0-9-]{0,63}$; unique in feed; stable across revisions |
| revision | positive safe integer, increment to change previously dismissed copy |
| enabled | boolean |
| category, severity | closed enums above; independent |
| platforms | nonempty unique TargetPlatform[]; 'all' exclusively when present |
| minVersionInclusive, maxVersionExclusive | string or null; canonical MAJOR.MINOR.BUILD (three decimal digit groups, no v; third group exactly five digits; major/minor nonnegative safe integers without leading zeros except 0); if both non-null, min strictly precedes max |
| exactVersions | array of 0–50 unique canonical versions; empty means no exact filter; when nonempty require membership in addition to range |
| startsAt, expiresAt | UTC ISO timestamps with seconds and Z, matching YYYY-MM-DDTHH:mm:ssZ, calendar-valid via round-trip; startsAt strictly before expiresAt; start inclusive, expiry exclusive |
| title | nonblank plain string, max 120 UTF-16 code units |
| message | nonblank plain string, max 2,000 UTF-16 code units; line breaks preserved; no HTML/Markdown interpretation |
| action | closed enum above; destination only via client config |
| repeatAfterHours | null (dismiss this revision permanently) or integer 1–168 (snooze duration) |
| acknowledgementRequested | boolean; changes dismissal label when true; does not force acknowledgement or send it to server |

Reject a non-object root, unsupported schema version, extra properties, missing fields, bad enum/primitive, invalid dates/ranges, duplicate id, invalid list, or any invalid record as an invalid response; keep the most recent valid in-memory feed while re-evaluating its expiry, or show nothing if none exists. No untrusted HTML, URLs, executable snippets, arbitrary modal styling, authentication or remote action handlers are accepted. Max response body 65,536 bytes, measured over streamed bytes before JSON parsing, cancelling the reader on overflow; if content-length is present and above the limit reject before reading. The reader loop must exit on abort, including after headers; use a fatal UTF-8 TextDecoder. Fetch HTTPS only, no redirects, cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', signal; reject non-2xx, unreadable/malformed bodies and oversized content. No empty-response special case: a valid empty feed explicitly withdraws all notices. JSON schema version is not an app version.

compareVersions compares the numeric major, minor, build slots in order, not lexicographically and not as decimal fractions. Range filtering uses these three slots; the five-digit build counter is cyclic, so when targeting multiple builds across a wrap within one major.minor the operator uses exactVersions and null range bounds, not an ambiguous continuous range. Never expose Android versionCode as the version. The app displays installed version as v<version.json.version> exactly if shown. Invalid installed version suppresses notices (no guesses).

Eligibility requires enabled, now >= startsAt and now < expiresAt, platform match, version bounds and exact filter, and no receipt suppressing the current id+revision. Sort critical, urgent, important, info, then startsAt ascending, then id ascending using deterministic ASCII comparison. Show only the first selected notice at a time; after dismissal immediately select next. No auto-repeated modal stacking.

NoticeReceipt = { dismissedAt: number, suppressUntil: number | null }; both timestamps epoch milliseconds, null = indefinitely for this revision, finite nonnegative integers otherwise, suppressUntil >= dismissedAt. receiptKey is id + ':' + revision. makeReceipt uses now plus repeatAfterHours * 3600000, else null. On future time, a receipt with suppressUntil equal to now is eligible. On successful fetch prune receipt keys not in the feed and receipts past their suppressUntil; malformed storage entries ignored; invalid JSON or inaccessible storage treated as empty; writing catches failure, in-memory receipts continue for this session. When storage is inaccessible, no promise of cross-launch acknowledgement is made. Receipt store exclusively contains local ids/revisions and timestamps; no identifying data, no cloud sync.

### RA-1.3 — Configuration, action routing and refresh lifecycle

AnnouncementConfig has readonly endpoint:string; storageKey:string; installedVersion:string; platform:AnnouncementPlatform; upgradeHref:string; upgradeLabel:string; releaseInfoHref:string; releaseInfoLabel:string. The SanctissiMissa adapter derives endpoint from APP_LINKS.appSite + '/announcements.json', releaseInfoHref from APP_LINKS.appSite, storageKey from version.json.internalName + ':announcements:v1', installedVersion from version.json.version, and platform from detectAnnouncementPlatform(existing isTauri(), navigator.userAgent). Native Android takes precedence over Linux in user-agent matching; native 'Windows' maps windows; native 'Linux' maps linux; other native maps native-other; any non-native context maps web, even on an Android device. No user-agent string leaves the client. For web upgradeHref = https://sanctissimissa.surge.sh and label 'Open latest web app'; Android upgradeHref = 'https://play.google.com/store/apps/details?id=' + version.json.packageName (currently mba.robin.helloword), label 'Open Google Play'; Linux, Windows and native-other upgradeHref = APP_LINKS.appSite, label 'Get update information'. For all releaseInfoLabel = 'Release information'. The owner must verify each destination on its real distribution channel before release; no assertion that a new release is already published. App-specific values live only in the adapter, never in reusable code.

Actions render ordinary HTTPS anchors with target="_blank" rel="noopener noreferrer", as used for existing About outbound links. Reject or omit invalid/non-HTTPS configured links; never use arbitrary feed destinations. Upgrade action does not trigger an APK download, change signing, force an unsaved-work reload, or falsely claim success. Web's existing service worker update mechanism handles updates separately. Navigation links leave the current reading surface intact; follow the native platform's external-link behavior and verify with device UAT. Selecting an action does not dismiss the notice; user retains direct dismissal control on return.

React effect begins the check after the component mounts, never awaits it during render/boot. It refreshes on initial mount, visibilitychange to visible and online events, plus every 15 minutes while visible. Avoid overlapping requests: at most one in-flight request; skip foreground-triggered attempts if last attempt started less than 60 seconds ago; interval/initial mount attempt checks use same rule. Each request gets its own AbortController and 5-second timeout, covering headers + body. Abort on unmount and ignore late async results; React StrictMode setup/cleanup/setup must not leave the second setup throttled by an aborted first setup. Errors never surface a startup error, spinner, toast, blocking modal, unhandled rejection, or diagnostic-secret payload; optional diagnostics remain existing fetch tracing. On no connection / 404 / malformed feed / 5xx / timeout, app remains fully functional; on a cold launch there is no persistent cached remote notice (receipts only). If a session already has a valid feed, retain it until a successful replacement and filter by dates. Re-evaluate selection on receipt update, every 30 seconds while mounted, on foreground and on feed replacement, so expiry and snooze recover in long-lived sessions. No service-worker runtime cache rule for the feed, no changes to the PWA registration.

### RA-1.4 — Exact UI behavior and accessibility

One independently dismissible, app-themed overlay at the top center inside viewport safe areas. No scrim, no focus trap, no dialog that blocks navigation, no automatic focus stealing. Info and important use a compact banner with severity label, title, message, optional fixed action and dismissal. Urgent and critical use the same non-modal surface with a clear higher-contrast warning border and emphasized action (startup popup). Its explicit severity text is 'Information', 'Important', 'Urgent', 'Critical' respectively, not conveyed only in color. Message displays actual supplied plain text with line breaks. Do not insert fictional security incidents into the production feed.

For info/important live region is role="status", aria-live="polite"; urgent/critical region is role="alert", aria-live="assertive"; controls are ordinary focusable native controls, with heading/title, visible focus, no autofocus. Dismiss button labels: 'Acknowledge' when acknowledgementRequested true, otherwise 'Remind me later' if repeatAfterHours non-null, otherwise 'Dismiss'; acknowledgementRequested never disables dismissal. The action label comes from config and appears only for a valid configured href. No dismiss on incidental background clicks. On Escape while focus is inside the notice, dismiss the notice, stop propagation for that event; outside focus, Escape continues to serve the app normally. No notification overlays an entire phone viewport: fixed top inset max(12px, env(safe-area-inset-top)), inline margins min 12px plus applicable safe-area, width min(560px, available viewport), max-height min(55dvh, available viewport), scrollable message independent of visible action row, 44px touch targets, wrapping button row and no horizontal overflow; z-index above normal app chrome/splash while retaining underlying interactions outside its bounds. Use scoped class names and inherited color tokens when available with explicit neutral fallbacks; critical/urgent contrasting border and text in light and dark themes. Reflow at phone, desktop and zoom sizes; user can reach Mass and bottom-right version immediately after dismissal. No separate screen/tab, no account setup and no notification badge covering navigation.

### RA-1.5 — Operator publication (outside client build)

Static origin is https://sanctissimissa.online/announcements.json, managed independently from the Vite/PWA distribution. ops/announcements/announcements.json ships empty initially; do not put it in public/ or couple its upload to app builds. The operator copies the checked file into the shared host document root after passing `node --experimental-strip-types scripts/validate-announcements.mjs ops/announcements/announcements.json`; upload as an atomic same-directory replacement, content type application/json; charset=utf-8, Access-Control-Allow-Origin: * (public credentialless feed for native WebViews and cross-origin browsers), Cache-Control: no-store; verify GET, response headers and JSON through HTTPS from the actual web origin and native runtime. Configure only this path on the shared host, not global web policy. No database, billing, analytics, new server, credentials in app, or Cloudflare. The host deploy is a separate authorized operation; no changes to live hosting during the isolated PR.

Author a new record with unique id and revision 1, dates, version/platform filters and actual category/severity/message/action. To correct an active notice increment its revision. To withdraw, disable the record or publish a valid empty feed; expiry always works locally. Keep archived operator copies; do not delete unrelated content. The README includes a valid test-only urgent security example (clearly labelled synthetic; never published to production), and a cryptographic signing informational example. For preview, use local intercepted/test response, not a fake announcement on public hosting. No key upgrade is implied by implementing the notice channel.

### RA-1.6 — Test rubric and release choreography (pre-implementation acceptance)

After explicit signoff, derive CHECKLIST.md stanza RA and append the following rows to DOCS/TEST_RUBRIC.md before code; use exact baseline and architecture digest in checklist metadata. Each task has named files, deterministic signatures, end-state assertions and model assignment. The sole isolated branch/PR contains only RA changes; do not modify version.json, package.json build scripts, signing, native packaging or active release state. All source edits are committed and pushed to the isolated branch. PR remains draft until review; no auto-merge. No native build while the existing build is in flight without operator approval.

| ID | Verification | Expected direct result |
|---|---|---|
| RA-T01 | Node test valid schema, all categories/severities/platforms/actions, empty feed, bounds, exact versions, numeric compare, duplicate/extra/missing fields, text length, invalid timestamps and version data | Deterministic selection, priority/order and reject behavior; no malformed notice displayed |
| RA-T02 | Node test fetch with fake injected response: OK JSON, invalid JSON, non-OK, oversized content-length/stream, abort after headers, rejected request, invalid URL | Bounded request/parse; failures handled; last valid in-session data unaffected by rejected fetch |
| RA-T03 | Node test receipts including once, timed repeat at exact boundary, revision change, invalid storage, throw from storage, expiry/withdrawal | Once/snooze semantics, new revision appears, no app failure, removal after valid empty feed |
| RA-T04 | Web build using existing npm run build:vite in isolated checkout; preview completed dist-web immediately (not production Surge), then full suite; preserve current dist and build | Actual user-testable web output first, no waiting for native platforms, exact branch/paths provided |
| RA-T05 | Browser UAT using local intercepted feed: success, no network, slow network, invalid JSON, expiry, priority and dark/light at 360px and desktop, keyboard and 200% zoom | Corpus/App startup independent, popup readable/dismissible with reachable controls, no horizontal scroll or unsolicited reload, no blocked Mass; screenshot/screencast with qualitative observation |
| RA-T06 | Android / Linux / Windows target device UAT and correct store/official information actions | Matching notices only, working external action without destroying reading state, offline launch works, dismissal persists; verify actual destination, not merely href |
| RA-T07 | Actual public feed deployment after operator authorization: validate HTTPS content-type, CORS and no-cache from real web/native clients; edit/withdraw without app rebuild | Correct notices show on eligible launches; withdrawal removes notice; verified published feed, no synthetic incident on production |

Unit/source tests are structural evidence, not substitutes for visual/real-device acceptance. Report SHIP-READY only if all required rubric evidence is successful; if device/host checks not run report those rows as incomplete. The newly implemented mechanism enters the next coordinated release through the existing release driver only after operator authorizes merging and release. The currently running v3.4.55531 build does not change.

---

## SE-1 — SanctissiMissa edition lineage and application identity (2026-12-17)

**Metadata:** operator Robin; product family SanctissiMissa; status operator-directed product/repository intent, implementation not dispatched; source identity GitHub repository ID 1492372571, `master`, baseline `cf1c405f3c3bc87cba99a7d098c8741828090a6a` (3.7.58388). This section supersedes previous *active repository naming* statements, not historical provenance. Architect owns specification; coder owns implementation after the applicable signoff/checklist; release operator owns package/marketplace cutover. The source rename is performed by Robin. No rename, template creation, package migration, billing, build or deployment is implied by committing this document.

### Product and repository relationships

| Entity | Target | Identity / scope |
|---|---|---|
| Legacy HelloWord / previous Lite | Historical releases and repositories | Existing `mba.robin.helloword` package lineage; preserve existing store listing, installed data, signed artifacts, user entitlements and provenance. |
| SanctissiMissa Lite | `rebots-online/sanctissimissa-lite`, `master` | Rename existing v3 repository (ID 1492372571), preserving git/PR history and all-platform release lineage. The existing native app ID `mba.robin.helloword` is retained for Lite and its existing Android upgrade path, including signing and data compatibility. Robin confirmed the existing 3.x production listing has 100+ users and needs a 16 KB-compatible successor. The public product/repository naming is aligned to SanctissiMissa independently of this immutable upgrade-path identity. |
| SanctissiMissa Full / Pro | Intended `rebots-online/sanctissimissa`, `master` | Generate a **new repository from the renamed Lite template**, recording source repo ID and exact template source commit; template generation creates independent history. This is the full chatbot/Companion edition, offered to Lite users as a Pro upgrade. Proposed distinct native app identity `com.sanctissimissa.app`, subject to confirmation before any production build or store registration. |

As observed when documenting, the old Lite name redirects to preserved historical repo `rebots-online/sanctissimissa-lite-old-deprecated-17dec2026` (ID 1437305337), while the intended Full repo name is occupied by historical repo ID 1356702332 (v1.69.99005). Preserve and rehome that repository under an explicitly approved historical name before creating Full; verify ownership/name availability and never confuse its old artifact lineage with the new Full edition. Lite is the sole active Lite development head. Full is the deliberate parallel product sibling, not another alternative Lite head: one authoritative `master` per edition. Capture common fixes in the originating architecture/checklist and propagate consciously to the other edition where applicable; the template copy does not auto-synchronize. Version lanes and distribution records distinguish products under CC10.

### Identity/configuration and upgrade

The repository slug, visible product name, application namespace, native package/bundle ID, storage scope, canonical deployment URL, signing and billing identity are separate fields. The build's tracked `.env.example` documents its complete contract; each edition's configured values come from its own `.env` / Admin-Manual pointers and are materialized consistently into Vite, Tauri, Android Gradle, desktop bundle metadata, storage and release manifest by a validated build-time generator. Existing `VITE_APP_NAME`, `VITE_APP_NAMESPACE`, `VITE_APP_URL`, `VITE_STORAGE_SCOPE` are the foundation; architect any actual new keys/migration JSON before coding. Derive current repo identity from Git remote/provider metadata; an explicit publication repository is separately configured only when required. No implicit identity fallback crosses editions. Tests prove generated identities are consistent and distinct. The historical `mba.robin.helloword` literal in Tauri and conflicting storage documentation are migration inputs, not target values.

The operator confirmed that Lite retains `mba.robin.helloword`: the 100+ existing users must receive the 16 KB-compatible successor through the already-published 3.x Play listing. Detach the **Full** edition from HelloWord identity using its own new native ID (candidate `com.sanctissimissa.app`, pending exact confirmation). A different Android application ID creates a distinct installed app and Play listing, not an in-place update even with the same signing key. Validate Lite's application ID, signing certificate, increasing versionCode, 16 KB native library/packaging compliance and installed-data continuity against the existing listing; preserve its storage namespace and data scope unless an explicit migration is verified. Full may coexist alongside Lite. Design explicit opt-in handoff and entitlement recognition before Full launch, without assuming cross-package portability or a second payment. A commercial Pro upgrade is an offer/entitlement plus installation or access to the separate Full application, not a runtime package-name mutation. Full provides contextual chatbot/Companion functionality; Lite remains the standalone liturgical reader/map educational experience. Document shared libraries and edition-specific build gating before modifying existing chatbot code. The Pro entitlement, checkout route, store policy, inference provisioning and any existing paid-entitlement migration are separate architecture decisions; no inert upgrade action, duplicate charge or implied current availability. Existing Lite behavior is not changed by this documentation.

### Publication baseline

Lite web target remains `https://lite.sanctissimissa.com` (repair and verify routing first); preserve the existing `sanctissimissa.surge.sh` instance and defer the `sanctissimissa.online` iframe transition until verified embed acceptance. Full's web target is undecided and cannot collide with Lite. Repository renaming must not trigger a release, change a live deployment, reset device identity, change version stamps or move existing dist/LFS artifacts. Verify new GitHub name retains ID 1492372571, head and merged PRs; update current Git remotes, tool integrations, Admin-Manual/hKG and active references, retaining historical URLs as provenance. The operator will perform the rename/template operations; namespace implementation and release follow their own approved architecture/checklist and verification.

## LR — Liturgical re-edification (2026-12-17)
**Project** SanctissiMissa Lite · **base** 02518b5161a42cff6a9b32509b435a91422f9257 · **owner** Robin · **scope** Mass only · **execution** architect → checklist → coder (GLM 5.3 class; existing coding agent) · **status** approved target, not release evidence.
**Incident:** Gloria omission appeared only as an exclusion glyph and ! Gloria. Operator approved the complete system, with no further discovery approval. Preserve the existing Gloria content and app identity mba.robin.helloword.
**Model:** src/core/liturgy/reEdification.ts exports a closed topic union gloria, credo, alleluia, iudica, gloria-patri, ite, ultimum-evangelium, commemorations, color; explanation {topic, label, state: omitted|substituted|context, message, rule, significance, reference, anchor}. The resolver takes DayInfo and actual selected propers/anchors; it must share Gloria and Credo predicates from massSpecials, never infer missing text is liturgically omitted. Explicit rule, Requiem, Passiontide, rank, chant selection and precedence reasons use actual known inputs; when a cause is unknown omit the teaching rather than fabricate. Keep existing Gloria marker behavior. Credo reason shares credoOmit decision. Iudica uses Introibo condition; Gloria Patri only at Introit and Lavabo where prescribed, never the Greater Doxology. Dismissal uses Requiem substitution only where engine supports it; Last Gospel explicit directive only, not every Requiem. Alleluia reason only where a real Tract replaces it; link to rendered chant. Commemorations explain actual DayInfo.commemorations, never invent an omitted candidate; color describes current color and selected feast/temporal use, not an unsupported rationale. Content cites 1962 Missal General Rubrics and Ritus servandus by relevant heading; distinguish rules and exceptions from actual selection. All data is offline.
**UI:** existing GloriaOmissionControl becomes facade over a shared LiturgicalExplanationControl (native dialog, portal, focus restoration, Escape, close, keyboard/touch); compact visible context-specific reason, glyph only for omission, click opens dialog titled by topic, first This Mass, then general rule, exceptions, significance, reference. No chatbot input or entitlement added in Lite; typed explanation carries context for future Full chatbot. Map/strip and compact picker use same reason registry; omitted stations remain non-navigation educational buttons; other active stations keep navigation, with adjacent teaching controls, no nested buttons. Section Reader exact Gloria marker retains handling; other explanations at their canonical section (Incipit, Kyrie, Credo, Tractus, Introitus, Offertorium, Conclusio, Oratio); no alteration of actual liturgical text, annotations, exports, or Office/Scripture. Color and commemoration controls at mass map/reader context. Use existing style tokens and component CSS; no decorative fake chat.
**CI/CD:** preserve deliberate workflow_dispatch (no automatic paid Actions). Add source regression step to .github/workflows/build-all-platforms.yml, retain test/web/native stages, disable LFS checkout, no upload-artifact Actions storage; versioned build artifacts <100 MB ordinary Git blobs, larger artifacts stay local and are individually ignored in dist/v<version>/.gitignore, generated from the manifest by scripts/release-artifact-routing.mjs (100,000,000 byte cutoff). The same script verifies each artifact size/hash, rejects partial manifests for publication, and uses authenticated gh release create/upload (no clobber) only when explicitly invoked with --publish --repo and a complete manifest. Existing versioned archive and artifact links remain; no history rewrite. Manual CI takes a verification-only option (unit tests and web compile) plus a self-hosted release option invoking canonical build_all.sh --build-only; publish only by explicit host-side command after all cross-host collection/signoff, not on mirror push. No Forgejo or LFS at this time; .gitattributes remove LFS filter rules for future build artifacts (historical pointers unchanged). Deployment only to lite.sanctissimissa.com, existing Surge.sh and shared-hosting iframe untouched. Current deploy script uses Surge for the custom target; do not run it without verified routing/authorization. Build with canonical build_all.sh on authorized host with corpus, dependencies and signing; build-only if publication unavailable; record tests and actual served version separately. Do not claim a completed release without artifacts or deployed verification.



## §K.5R — Restore the functional Mass subway map (operator approved 2026-12-17)

| Metadata | Value |
|---|---|
| Change ID | SM-MAP-ACCORDION-20261217 |
| Project / branch | SanctissiMissa Lite · `codex/restore-navigable-subway-map` |
| Scope owner | Architecture → checklist → independent coder → verification |
| Status | Authorized target; not yet implemented or verified |
| Baseline | v3.7.58388, `master`; `MapStrip.tsx` blob 6676d97ca0d6b6593025c3e921420f1756d98a64 |
| Deployment order | Existing CI/CD release path; Lite first, other deployment targets only after verified Lite |
| Explicit exclusion | Rank badge / masthead class display unchanged |

**Correction of §K.5 (Mass only).** The compact fallback in `MapStrip` currently substitutes a single button and `.route-track .mstation` pointer-events:none anonymous dots when the measured width cannot fit all stops. This violates decision 17 and the operator's purpose: signposted, directly actionable navigation. The no-overflow requirement means overflow is confined to the horizontal route viewport, not elimination of station identity. Office/Scripture navigation contracts are preserved without incidental redesign.

**Canonical grouping:** Eight ordered signposts, using formal Latin names and the existing Mass station model, not a second liturgical eligibility engine. Group names and exact existing station IDs:

| Signpost | Line | IDs in order |
|---|---|---|
| Incipit | catechumens | asperges, iudica, confiteor |
| Introitus | catechumens | introitus, kyrie, gloria, oratio |
| Lectio | catechumens | lectio-l1, graduale-l1, oratio-l1, lectio, graduale, alleluia, tractus, graduale-p, evangelium, credo |
| Offertorium | faithful | offertorium, lavabo, orate-fratres, secreta |
| Præfatio | faithful | praefatio, sanctus |
| Canon Missæ | faithful | canon |
| Communio | faithful | pater-noster, agnus-dei, communio, postcommunio, super-populum |
| Conclusio | faithful | ite, ultimum-evangelium |

**Presentation and behavior:** Across all widths, show one readable named signpost for each nonempty group (one canonical route, gold catechumens/burgundy faithful). The initial Mass strip is collapsed: no invisible or unlabeled stations, no compressed 20-dot track. Group signposts are real buttons with accessible names and expanded state; tap/click to expand that group's eligible stations **in place** along the uninterrupted track, tap again to collapse; one group open at a time is the accordion behavior. Canon is a singleton direct navigation signpost. The expanded group uses the existing station button and teaching-control paths, including omissions/explanations, actual anchors, propers/conditionals, flyouts and direct jump; the actual group membership is a projection of the already resolved station list and retains each listed stop in original order. The context explanation controls for color/commemorations stay reachable; the existing full Mass map remains reachable. Explicit interaction alone changes the accordion expansion; reader scroll-spy lights the current group and actual stop (if expanded), with an intelligible current-station label when collapsed. Changing date/view resets open group. Reader position changes should bring the active marker into the horizontal viewport when necessary without scrolling the document or yanking a user back during manual exploration; explicit expanding/collapsing scrolls only within route bounds. The strip remains within masthead/layout safe area and uses a native horizontally scrollable route viewport, usable on touch and mouse/keyboard, no body overflow, no tiny glyph-only navigation. Minimum 44px targets. Each visible navigation dot has a legible label; never shrink labels/dots to fit the entire route. Distant stops, including anything after Communion, can remain naturally offscreen. A group button never jumps the reader except Canon's direct station. Do not modify liturgical data/rank, page navigation, omission eligibility, full map, or release conventions.

**Entities:** `src/core/model/massMapGroups.ts` (pure grouping map + function; tests cover all current MASS_ORDO IDs exactly once, preserved sequence and day-filtered/omitted stations); `src/ui/MapStrip.tsx` (Mass-only inline accordion projection, interactions and container scroll-follow); `src/styles.css` (Mass-only selectors preserving global layout); focused UI and model regression tests. Existing `teachingStripStations`, `stationAnchorFor`, `stationExplanations`, `MapFlyout`, and App reader-focus/scroll-spy are authoritative, unchanged in semantics.

**Verification and release:** Relevant unit tests, full npm test, typecheck, web build; responsive interaction checks at phone (360px), foldable/landscape (640–850px), desktop (1280px+) for named signposts, 44px targets, expand/collapse, horizontal scrolling, exact anchors, active marker, Advent omitted Gloria/Credo teaching, seasonal/Ember stops, unchanged rank, Office/Scripture unchanged and no document overflow. Device/build deployment gates: build in place at root `dist/<vmaj.min.build>/`, preserve historical outputs/no deletion, no LFS or Forgejo assumption, assets >100MB handled by existing release policy, APK unzipped and device-tested before AAB upload, native symbols and existing build metadata preserved. Run existing CI/CD tests, merge only verified branch, use documented authenticated release path and validate Lite deployed version+feature before further targets; report any unavailable runner, signing key, target, or deployment capability precisely, no fabricated attestation.


### §K.5R.1 — CI/CD gate and explicit Lite-first publication

The existing manual workflow's run 50162306114 on pre-change master failed in full `npm test`: 18 failures including missing `assets/missal.db` on the GitHub-hosted runner, and other pre-existing failing assertions. Web build and native release were skipped. Do not claim or mask this baseline. Extend the existing `.github/workflows/build-all-platforms.yml` manual-dispatch workflow without automatic Actions spend: run the dedicated Mass-map regression (`node --experimental-strip-types --test tests/massMapGroups.test.ts`) and project typecheck immediately after `npm ci`, independently identifiable before the existing full-suite/web steps. Keep those full-suite and web gates mandatory. Preserve no LFS, no Actions artifact storage, self-hosted build-only driver, and no implicit publication. Add a separate explicit boolean manual-dispatch input `publish_lite` (default false): only in release mode on master, following successful full tests, web build and build-only native stage on the same provisioned host, run the existing `npm run deploy:web` command to publish the already built output to its hard-coded sole Lite target `https://lite.sanctissimissa.com`. No new credential materialization, no DNS/other target changes, no unstamped re-build, no Play upload; any failure remains visible and blocks subsequent deployment. Operator's current Go authorizes dispatch of the release with Lite publication if the verification and merge gates pass. Query actual workflow/host result and verify served version and interactive map before attesting live release. No broadening to other targets.

**Exact revision guard (independent verification):** The release runner must retain the existing checked-out `master` branch for version stamping, but verify `git rev-parse HEAD` equals the dispatch `GITHUB_SHA` *before* invoking build_all.sh. A moving master must abort rather than build/publish untested source. This guard is mandatory for the newly authorized Lite publication step.

## §K.5S · Scripture book, chapter and verse navigation
Project SanctissiMissa v3 | Owner Robin | 2026-12-19 Toronto | Status specified | KStore SM-SCR-01 | Base 45d81d62 | Executor UI | Depends on Y.3, decision 23, CorpusDb, BibleView | Verification by rendered interaction

Restore Scripture on every width. Each canonical book is a named stop on the persistent horizontally scrollable line. Hover opens its chapter list directly below. Moving over a chapter reveals actual verse numbers to its right in an adjacent pane. Reserve room for both panes at the viewport edge. Keep the menus reachable while crossing them. Taps and keyboard must also permit book, chapter and verse selection, dismissal and repeated navigation. Use corpus keys for exact deep links, including sparse verse numbers. Preserve direct book and chapter reading. No changes to Mass, Office, rank or the library catalogue.

## §K.5T · Clockwork Sanctum appearance and audible navigation
Project SanctissiMissa v3 | Owner Robin | 2026-12-19 Toronto | KStore SM-JEWEL-01 | Status specified | Executor UI | Depends on SM-SCR-01 and ThemePicker | Evidence in CHECKLIST

Opt-in theme family with light, dark and existing system modes. Original brass, enamel and gem details on reader controls. Preserve liturgical colour and reading contrast. Scripture book and chapter dwell gives a soft low bell after deliberate user activation, with cooldown and cancellation on exit. Selection gives differentiated mechanical or pitched cues. Local Web Audio only, no remote media. Independent persistent device switch, quiet fallback. Scope excludes TTS and narration.


## GH-NATIVE-20261220 · SanctissiMissa Lite hosted builds

Owner: release engineering | Date: 2026-12-20 Toronto | Branch: master | Status: authorized build attempt | Scope: CI only

Use a dedicated, manually dispatchable GitHub-hosted workflow to build release-mode candidates on Windows, Linux and macOS, with Android on Linux. A narrow workflow-file push trigger starts the initial attempt. Run each target independently and retain downloadable artifacts briefly. No deployment, production promotion, billing changes or debug signing. The existing self-hosted workflow remains available. Unsigned output is for verification only. Restore the operator-supplied December 17 missal from compressed private repository input and verify SHA-256 9c35b030e7c228660d77acc1e82d7dbac2e4ba0e03e54ac9b0265d11ee05f57b before building. Abort on mismatch. Preserve CT123 behind Zoraxy.


## Release automation · RA-20261220 · SanctissiMissa Lite

Owner: release engineering | Toronto 2026-12-20 | master | Source: Admin-Manual CC2, CC4, CC11, CC12, CC14, TC10 | Execution: sequential, scoped pushes | KStore key: sanctissimissa/release/20261220

The public entry is `bash build_all.sh`. The same release controller drives local builds and manual hosted jobs. Allocate one fresh minor and Play code through the product stamper before building. Push the scoped metadata first. Each independent platform consumes that exact revision. A fresh dispatch, including a retry, allocates another stamp. A failed push cannot authorize builds. No automatic push-triggered releases. Preserve previous artifacts.

Android uses the shared Admin-Manual PlayStore key locally, or the same key supplied by protected runner configuration. Require release mode and signed APK/AAB, include native symbols and never hand back unsigned intermediates. Keep credentials outside source, manifests, and artifacts. Require the exact December 17 missal and restore the private compressed inputs if absent. No fallback. Preserve the Lite-only CT123 target behind Zoraxy.

Use root dist/v<display-version>/ and per-file links, plus immutable per-platform hash inventories. Native packaging tools may require their internal output paths. Document those limitations. Continue independent work on failures, bound transient retries, and preserve failure evidence. Separate build status from acceptance. Require evidence of installation, functionality, purchase and deployment before completion. Do not auto-publish.


## §L.23 · Actual bookstore checkout and delivery — SM-BOOK-LIVE-20261220

| Metadata | Value |
|---|---|
| Project / operator | SanctissiMissa Lite v3 / Robin |
| Date / scope | 2026-12-20 Toronto; paid reading checkout, reconciliation, release configuration; web, desktop and native Play |
| Baseline | master 1fc15e9a2540a56bdf85d352280a4791035cf81d; v3.7.58388 |
| Authority | Operator's request to check actual purchasing, repair in a PR, merge to master and build all; §§L.5–L.7, L.19, L.22, RA-20261220; Admin-Manual I2/I3, CC2/CC4/CC7/CC12/CC14 |
| KStore assignment | SM-BOOK-LIVE-01; architect → checklist → coder → independent source/build review |
| Status | Specified; live purchase and release acceptance not yet established |

### Observed defects

RevenueCat project proja6953637 has production Web Billing app app714b760e8a linked to Stripe, and Confessions is a one-time product with USD 2.99 live provider price; the non-current offering identifier is `bookstore`. The Play app app3f13788948 (mba.robin.helloword) currently reports service-account credentials unconfigured; a listed SKU is not proof of a purchasable Play product. No Test Store. The checked-in WebBillingAdapter incorrectly parses raw subscriber offerings responses and POSTs to a guessed web_checkout/sessions endpoint, treating HTTP success as payment without showing any checkout. The canonical release driver sets channel but its hosted workflow never supplies bookstore URL, signing public keys or public billing SDK keys. The Lite and service endpoint could not be reached in this execution environment; do not assert an outage at the origin on that evidence alone. The launch packages are curated selections (e.g. Confessions contains selected passages from Books I, VIII, IX, X), not complete books; disclose that before a charge; do not represent them as full texts.

### Authoritative contract

1. `src/core/entitlements/web.ts`: pin `@revenuecat/purchases-js@1.84.1` in package.json and package-lock.json (npm resolved integrity). Preserve the existing stable web customer ID in localStorage; require secure random generation and durable storage before initiating payment; fail closed if unavailable instead of using all-zero IDs. Configure the SDK once with the live rcb_ public SDK key and the stable customer ID. Fetch `getOfferings().all.bookstore.availablePackages`; select only packages whose `product.identifier` exactly equals the canonical requested app ID with hyphens converted to underscores and whose `product.price.formattedPrice` is nonblank. Keep the actual package object associated with the displayed price; use `purchase({rcPackage: pkg})` to present real RevenueCat checkout and await completion. Map SDK UserCancelledError and PaymentPendingError distinctly; other failures propagate; no fabricated receipt, no raw checkout session endpoint or fallback prices. Restore retrieves SDK customer info for the same persisted ID and independently reconciles on the server. Keep SDK import exclusively behind the existing compile-time web guard, never in a Play build.
2. `src/core/entitlements/purchases.ts`, `index.ts`: a usable channel requires the appropriate adapter, receipt verification service, pinned signing keys and live product price. Extend WebCheckoutAdapter result with pending. Before any checkout, require a fresh reachable catalogue containing the selected paid product and its expected entitlement (bundle or edition) with delivery metadata; verify advertised edition and license key IDs/SPKI values equal the build-pinned values (no trust on first use). Acquire the busy lock before asynchronous preflight; no simultaneous checkout, no checkout for already owned or unresolved purchase. After store-completion, reconcile through the existing /v1/play/verify compatibility contract (server-side RC lookup) and verify the signed license, subject/channel, and expected entitlement against signed payload; use only signed payload entitlement lists. If the expected entitlement is absent or server verification fails after payment, return false, show explicit payment-verification/restore guidance, and prevent repeat purchase for that product until reconciliation or confirmed cancellation. Pending is not success. Preserve free Haydock and permanent access. No entitlement from SDK/UI receipts. Restore may retry verification; if it still cannot reconcile, keep unverified paid content locked. Refund only on independently established transaction mismatch under the existing reconciliation/refund doctrine; no synthetic refund, unexpected second charge or automatic refund of a merely delayed grant.
3. `src/ui/library/BookstoreView.tsx`: show localized live price and checkout errors; pass the selected exact product and entitlement from edition/bundle to purchase controller; after successful verified purchase close purchase options and expose Download & Read / Open in Reader; on failure retain actionable Restore purchases. Disclose that four initial paid launch packages contain selected readings, not complete books, including when offered as a starter bundle. Never offer candidate works without delivery packages. Existing Reader and signed package install remain authoritative.
4. Release build configuration: generate a checked-in **public-only build input snapshot** `content/library/commerce-build.public.json` from authoritative Admin-Manual CREDENTIALS/SanctissiMissa/client-build.env (source blob 5ace3805ce3ed925ba0a43c6cffb7df4d2538d43) and RevenueCat production SDK public keys for the two exact app IDs above. Include schemaVersion, source reference/blob, project/app IDs, canonical API URL, signing public key ring and production public SDK keys ONLY; no secret keys, server access credentials or sandbox keys. This is an immutable derived snapshot for this release, not a second independently edited configuration source. The release driver `scripts/release.py` loads it for SanctissiMissa only and fills absent process env VITE_BOOKSTORE_API_URL, VITE_BOOKSTORE_PUBLIC_KEYS_JSON, and the channel-specific VITE_REVENUECAT_ANDROID_API_KEY or VITE_REVENUECAT_WEB_API_KEY; explicitly provisioned env has precedence; reject invalid channel key prefix / malformed configured key ring, never build an implicitly disabled storefront. Do not inject web key into Android lane or Play key into web lanes. Keep existing standard stamp, release-only signing, five-platform matrix, paths and artifact policy.
5. Verification gate: independent review of exact diff; compile TypeScript, npm build with real dependency, verify web build contains actual SDK checkout and Play build excludes it; exercise live Lite-first price → actual payment form → controlled purchase (operator-controlled live payment, no Test Store) → server verified license → download signed exact edition, read, reopen offline and restore. Validate service health/canonical route and real Play service-account credentials independently. No substitute mocked checkout, charge, or deployment claim. Existing integration harness may be updated to reflect supported SDK contract, not used to claim live success. Build all from merged master as authorized, but build success is not production acceptance; no auto-publish or Play upload. Preserve all previous source and artifacts.



### §L.23.1 · RevenueCat verification and channel-specific readiness (same authorized defect repair)

Metadata: 2026-12-20 Toronto | KStore SM-BOOK-LIVE-01E | scope: bookstore server and preflight contract | source: §L.23 and live RC project audit | status specified, existing backend must be redeployed before new purchases.

RevenueCat v2 documentation for customer active_entitlements shows items with internal `entitlement_id` and `expires_at`, not lookup_key. `services/bookstore/src/main.ts` creates RevenueCatClient with no lookup map; the old fallback would sign opaque IDs, so paid books would not unlock. In RevenueCat proja6953637 the four individual launch entitlement identifiers are real and attached to their respective production Web/Play products. The disclosed starter bundle has no `bundle_doctors-and-spiritual-classics` entitlement and its production products do not grant the fourth promised work. Play service credentials currently report unconfigured. Do not quietly edit commercial grants or charge on those paths.

- `services/bookstore/src/revenuecat.ts`: accept the existing explicit lookupKeyByEntitlementId for injection, but never pass unresolved internal IDs as a logical grant. For each ID without an explicit mapping, use authenticated GET /v2/projects/{project_id}/entitlements/{entitlement_id}, validate matching id/project and nonempty lookup_key, cache resolved lookup by internal ID, propagate failed lookup rather than issue a misleading license. Preserve known lookup_key from trusted RevenueCat response and lifetime/null expiry semantics; follow list pagination for active_entitlements without cross-origin URL following or loops. Use no client-trusted values/credentials. Existing RC key must have project_configuration:entitlements:read; absent permission prevents purchase readiness, not free reading.
- Add optional `RevenueCatReader.checkoutReadyProductIds(catalog): Promise<{play:string[],web:string[]}>` contract (bridge.ts); production RevenueCatClient implements it by checking project apps app3f13788948 (correct Play package, configured service account) / app714b760e8a (RC Billing with connected Stripe), authoritative project entitlement list and each published paid product's attached product records. Fetch with existing authenticated SDK server key, exact non-consumable one-time SKU (web hyphens → underscores) and exact app ID; no Test Store. Use pagination with bounded iteration, cache/coalesce result for at most 60 seconds, fail closed on provider failures; if an individual SKU is absent or incomplete omit that product on that channel. Bundle ready only if its exact entitlement AND every promised paid member entitlement are attached to the same exact production bundle product and all have verified delivery; current bundle must be absent. Free reading independent.
- `server.ts` GET /v1/catalogue returns `checkoutReadyProductIds: {play:string[],web:string[]}`. Intersect provider readiness with actual stored package integrity using existing readVerifiedPackage for corresponding edition(s); exclude missing/hash-invalid packages, unreviewed and unsupported entries. Require anonymous verification enabled for both existing compatibility channels. Optional readiness method absent or errors => empty arrays; still serve rest of catalogue. Do not use a static mock, infer attachment from product title, or expose secret/provider customer fields.
- `src/core/entitlements/api.ts` adds optional readiness field, `index.ts` requires exact product in selected channel list from fresh server catalogue before store checkout, `BookstoreView.tsx` only offers live paid action for readiness membership and live price and otherwise truthfully states verification/delivery unavailable. The older unpatched server cannot authorize a new charge, even if it returns price and signing keys. Restore remains allowed independently; never supply member grants from a bundle unless independently verified. No customer is charged solely for successful SKU discovery.

Deploy the backend from the merged revision to the existing CT136 service only via authenticated operator path, preserving SQLite, existing config/keys and package state. Confirm server readiness response through the canonical TLS origin before a live operator-controlled checkout or publication. If CT136 cannot be reached, state the source/build status and that live purchasing is not unlocked; do not declare the issue shipped.


## L.24 — Automatic durable GitHub Releases build-candidate delivery (2026-12-20)

**Metadata:** ID SM-REL-PUBLISH-01; operator Robin; date 2026-12-20; base build source d3b2ce08939ba31faf1d7088c9009aacda18cb20; source of truth Admin-Manual CC11/CC8; scope build-artifact publication only; architecture precedes checklist/coder. Supersedes the previous no-automatic-artifact-publication posture only for private repository GitHub Releases, by explicit operator instruction. No site deployment, Google Play upload, production promotion, credential changes or acceptance claims.

- After successful master canonical build (Run canonical release or Hosted native releases), a default-branch `workflow_run: completed` subscriber publishes the complete verified artifact set automatically. A manual workflow_dispatch with a completed run ID provides catch-up for already-started builds or safe resume; do not trigger another build just to mount assets. Never run for failed/foreign/PR/non-master builds or any re-run attempt; all six source jobs (reserve plus five platforms) must be successful. GitHub identity, run path, event, branch and artifact names must be verified against same repository API. No download from untrusted inputs or artifact execution. Minimal actions:read and contents:write permissions; serialize by version/run ID.
- Source run must have the exact five versioned platform archives plus one raw APK, no expired/missing/ambiguous artifacts. Derive stamp from actual artifact names, not arbitrary user input. Use actions/download-artifact@v8 exact source run ID with GitHub token and pattern, merged only into project-root dist/v<stamp>/, no /tmp or .tmp or rebuilding; preserve the APK as an actual .apk asset, not a zip. Validate five build manifests (same version/revision/versionCode, product/platform, status built), exact expected artifact counts Android 3, Linux 3, Windows 4, macOS 1, web 1, safe basename, expected platform-specific extensions, positive size, SHA-256 digest, no duplicates or extra files. Check revision is a reserved release stamp commit on master and contains this version/versionCode, source run head is ancestor, no invented inputs. Include all five manifests and checksum file alongside actual artifacts. No LFS, deletion, clobber, hidden staging of binaries or credential disclosure.
- Create private repository GitHub Release at tag v<stamp> targeting exact verified reserved revision, title SanctissiMissa v<stamp> — build candidate, initially draft and prerelease, not latest. Upload exactly verified files by their original stamped names; candidate clearly indicates build-verified only (installation, paid purchase, deployment acceptance not established; Windows unsigned MSIX is verification-only). Verify server-reported asset name, size, digest against all local assets before publishing draft as prerelease; verify published asset list and exact tag revision. Existing matching complete candidate is a no-op; resume a matching draft with only missing assets after verifying all existing ones; conflict or missing server digest fails without deleting/replacing. Never promote or deploy; existing acceptance contract in release.py remains unchanged. Failure leaves truthful pending/failed candidate evidence, not a claim of published completeness.
- Current target: run 50684560440 (v3.9.63390); if automatic subscriber did not see completion, manually dispatch publication of that exact completed run. Validate actual GitHub Release URL and asset inventory, especially directly downloadable APK. Only report release complete after source build and release publication verification.


## L.25 — Hosted Android disk-safe native release lane (2026-12-20)

**Metadata:** SM-ANDROID-SPACE-01; owner Robin; base fba9985ed71ed48966632f4d98266be0c959bbbf; evidence run 50684560440 job 156397658318; architecture → checklist → coder; Android build-only change, not Mass/Breviary/Reader or commerce behavior. v3.9.63390 successfully compiled Rust release once, then the Gradle rustBuildArm64Release recompilation failed creating libsanctissimissa_lib.rlib with OS error 28 (No space left on device). Keystore already provisioned; do not rotate or ask for credentials.

- Android's runtime only consumes the ARM64 shared object. Avoid building unused staticlib/rlib outputs (desktop manifest still needs its rlib; iOS/staticlib independent). For the Android Tauri invocation only, temporarily project exact `[lib]` Cargo.toml crate-type declaration to `["cdylib"]` inside the original workspace and restore exact original bytes in finally, no file removal or resetting edits, including if Gradle fails. Require exact expected line in lib section, fail on ambiguity, record effective build profile in manifest; no source file changes committed by the lane. Both initial Tauri invocation and Gradle android-studio-script see same manifest and version. In Android only override release LTO false to prevent redundant embedded bitcode/archive pressure; retain release optimization, no debug build, debug info 1 and strip none. Other platform profiles untouched. Record disk usage/free bytes before and after and exact effective flags (not secrets). No deletion of project, caches or other files, no /tmp, no redirect of build outside project root.
- Retain original Tauri APK+AAB build, production Admin-Manual upload key, Android app ID mba.robin.helloword, versionCode, 16 KB zipalign and APK/AAB signature, native payload identity, debug_info existence and native debugging archive checks in release.py. Do not skip Rust or packaging validation. Render real APK, AAB and debug symbols in final dist/v directory. Automatic GitHub Releases publisher §L.24 mounts complete successful matrix. New canonical master dispatch required by first-attempt stamp contract; never reuse failed stamp or unsigned fallback. Actual build success and release asset verification remain required before handback.


## L.26 — Bookstore entitlement webhook recovery (2026-12-20)

**Metadata:** SM-BOOK-RECON-01A; operator Robin; issue #11; predecessor PR #9; current master baseline 845bedd4c8945ffa00682bcb0277fea844c94319; architect → checklist → separate coder → reviewer. Scope exclusively services/bookstore; app artifact, liturgical reader, Mass, Office, navigation, and signing unchanged. Live service deployment CT136 and provider verification are separate acceptance boundaries. No unit testing, no payment simulation, no Test Store or live charges/refunds in this slice.

The existing receipt insert before provider sync permanently suppresses redelivery after failure: an event is stored, then entitlement synchronization throws, then duplicate event ID returns without reconciliation. Receipt is not completion. Correct this independent backend failure with a durable receipt-work queue, replay after interruption, and idempotent authoritative entitlement reconciliation. Preserve previously issued and existing legitimate grants; do not read purchase success or absence of charge from entitlement absence.

- `services/bookstore/src/schema.sql`: add non-destructive table `revenuecat_event_sync`: event_id TEXT PRIMARY KEY REFERENCES revenuecat_events(event_id), attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0), next_attempt_at TEXT NOT NULL, completed_at TEXT nullable. Index on completed_at,next_attempt_at,event_id. An outstanding receipt is exactly one with completed_at NULL; completed only after successful authoritative sync. Startup migration inserts missing work rows using received_at from existing event receipts, including legacy receipts whose completion is unknowable; no deletion. Replay fetches current provider truth, never applies stale webhook payload grants. Existing receipt payload and unique event ID stay intact.
- `repository.ts`: `recordWebhookEvent` atomically inserts receipt and work row with same timestamp, transaction rollback on failure; duplicate returns false but independently ensures work row exists. `getWebhookSyncStatus(eventId)` returns whether completed; `listDueWebhookEvents(nowIso,limit=10)` joins durable work to receipt event ID/type/app user only, sorted next_attempt_at,event_id and selects only incomplete and due; `markWebhookSynced(eventId,nowIso)` sets completed_at after sync; `deferWebhookSync(eventId,nowIso)` increments attempts and computes next attempt using min(900 seconds, 5 * 2^min(attempts,8)) from the pre-increment count. A crash between entitlement commit and completion may replay an idempotent provider snapshot, not lose delivery. No raw event contents/identifiers in operational logs. Legacy queue backfill on service startup inside DB schema initialization.
- `webhook.ts`: validate authorization and JSON as before; reject empty app_user_id; persist receipt before acknowledging; a 200 acknowledges durable receipt, not purchase or entitlement verification. Return same eventId, duplicate flag and synced flag (true only if previously completed). Never mark synced just because receipt exists. Remove direct network IO from receipt handler. New `WebhookSyncWorker` with a single in-flight asynchronous drain, started when server listens, stops scheduling on server shutdown, processes up to 10 due records in each drain (initial immediate drain and tick every 5s), resolves principal from repo as existing handler, calls bridge.syncPrincipal with webhook reason, marks completed only after success; on failure defer and continue other due records, log structured aggregate failure without raw provider error, user ID, event ID or payload. Ensure shutdown drains already in-flight worker before repo close; no concurrent drains; no unhandled async rejection; no timer when server not listening. Existing service is one process with SQLite WAL; do not add multi-replica deployment.
- `bridge.ts`: serialize all calls to syncPrincipal per rcAppUserId (webhook and HTTP) within the service; each queued call makes its own fresh RC read then existing replaceSourceGrants transaction; avoid stale read overwrites, clean queue on both resolve/reject, different accounts independent. Existing download/signature flows and eligibility checks unchanged; no direct modification to existing legitimate grants outside existing reconcile path.
- `server.ts`: wire worker lifecycle to listening/close and webhook receipt-only handler; return 200 only after receipt+work commit; add aggregate queue status to existing healthz (pending count and oldest pending receipt age in seconds; no user/transaction data), log each worker retry failure without identifiers; on server shutdown ensure worker stopped/drained before SQLite close. `main.ts`: integrate graceful asynchronous shutdown if required; do not close repo while worker uses it. Preserve response shape and status codes for other routes.
- Verify TypeScript build of server and source review of migration/queue/retry/serialization/HTTP semantics, no unit tests or synthetic payments. Live acceptance distinct: deploy to CT136 canonical route, verify authorized real provider delivery survives interrupted sync; on redelivery/restart, exactly one receipt, worker applies current provider snapshot, only successful processing marks completion, no user restore. No closure #11 from this slice/build alone.

**Issue #11 full reconciliation acceptance (still active):** The client restore-first lock in src/core/entitlements/index.ts must not be accepted as finished: it is not part of liturgical functionality. A dedicated bookstore commerce follow-up PR must establish durable server-created purchase attempts before checkout (authenticated account/channel/product/member entitlements, opaque stable attempt ID, provider transaction identity once available, idempotency, restart resume), correlate exact provider-authoritative production records; automatically query/reconcile through disconnection/restart without customer pressing Restore Purchases; classify pending/confirmed delivered/confirmed not charged/refund requested/refund verified/unidentified requiring operator-owned escalation. No repeat checkout while an actual duplicate charge remains possible; never equate absent entitlement/timeout with no charge. Only permit retry after authoritative safe terminal state. For confirmed paid-but-unfulfillable/mismatch, verified provider refund and reversal, not blind charge/refund or an instruction to customer. RevenueCat Web Billing purchase refund and Google Play order/purchase APIs differ; exact transaction identity and permissions established before mutation. Refresh signed license and download authorization on connection; already downloaded offline content cannot be revoked instantaneously. Verify real controlled payment, fulfillment/download, interruption recovery, failed/cancelled transaction safe retry and confirmed mismatch refund with evidence, no Test Store or customer-operated workaround. Author detailed next checklist before implementing the commerce adapter and purchase-attempt ledger; this row is release-blocking for **bookstore live acceptance**, not the unrelated application artifact build. Do not close #11 for source review, release artifact success, or webhook retry alone.


**L.26 compatibility addendum (verified baseline compile defect, 2026-12-20):** The unchanged `services/bookstore/src/identity.ts` blob 91d6ff281863dd5424af3e707c4e295a60338e65 fails TypeScript 5.9.3 TS2345 at createPublicKey under both declared minimum @types/node 22.10.0 and current 22.20.8. To unblock actual production service compilation, replace only the `type webcrypto` import and `type JsonWebKey = webcrypto.JsonWebKey;` alias with `type JsonWebKey` directly imported from `node:crypto`, the type accepted by createPublicKey. Retain JwkKey interface fields, parsing, allowed algorithms, signature checks, issuer/audience/time checks and all runtime behavior verbatim. No type assertion, any, suppression, dependency downgrade, or authentication redesign. Compile using the declared dependency ranges.

## L.27 — PD Work Studio LAN operator access (2026-12-20)

**Metadata:** SM-PD-LAN-01; operator Robin; project SanctissiMissa v3; baseline master b182a0cdd6d6c415dc662b38f74680de5ec91b77; status authorized target, runtime acceptance separate; architect → checklist → coder → behavioral review; scope operator tooling only. Operator directives: “Make it 192.168.0.0/24” and “Can it not be made to run like npm run bookstore”.

The standalone Node PD Work Studio (tools/pd-ingestor/server.mjs) accepts direct HTTP connections from the operator LAN 192.168.0.0/24, on default TCP port 8788 (retain the existing PD_STUDIO_PORT override), and preserves same-host access on 127.0.0.1. This supersedes the prior loopback-only README guarantee, not the D-v3-11 customer-app isolation or zero runtime npm dependencies. No customer app, bookstore service, external proxy, Ollama endpoint, catalogue or ingestion behavior changes.

- Root package.json scripts.pd-studio is exactly `node tools/pd-ingestor/server.mjs`; launch with `npm run pd-studio`. Existing optional Ollama environment settings pass through. No package dependency or version edits.
- Listen on IPv4 0.0.0.0 to accommodate any host address in the subnet (CIDR notation is not a socket bind address). Before URL parsing or route dispatch, admit only sockets whose actual local and remote IPv4 addresses both belong to 192.168.0.0/24, or both equal 127.0.0.1. Use Node's isIPv4 and exact first three octets; normalize an IPv4-mapped IPv6 address by removing its ::ffff: prefix and then validating IPv4. Other peers/interfaces receive HTTP 403 JSON {error: 'PD Work Studio is restricted to 192.168.0.0/24 and local loopback'}. Do not authorize via any forwarded header. This is a direct-LAN operator surface, not a public or reverse-proxied service.
- To prevent browser cross-origin/DNS-rebinding requests from accessing the admin API, require the HTTP Host to equal the actual local socket IPv4 address with the actual port (or localhost with that port, only for loopback); when actual port is 80 the portless versions are accepted too. If Origin is present, it must equal http:// followed by that accepted Host. Reject invalid Host or Origin before all routes with HTTP 403 JSON {error: 'Direct same-origin PD Work Studio access required'}. Preserve all existing routes once admitted. No CORS allowance, no new auth or credentials.
- Startup prints the localhost URL and every non-internal IPv4 interface address in 192.168.0.0/24 from node:os networkInterfaces(), using actual listener port; if none, explicitly report no LAN address currently available. README explains both npm run pd-studio and the direct Node equivalent, and opening the host's displayed LAN URL from another device. Host firewall permits TCP 8788 (or configured port) from the subnet only; no public forwarding. Retain existing Ollama local/cloud instructions and isolation from end-user bundles.
- Acceptance: inspect the whole server and root scripts for unchanged routes and app isolation, Node syntax check, launch actual npm script in a disposable source checkout with real catalogue files; request UI and catalogue over loopback, reject a mismatched Host and cross-origin POST before dispatch, reject a connection from an available out-of-subnet interface/peer even with forged X-Forwarded-For. On an actual 192.168.0.x host, open UI and catalogue from another LAN device and confirm a non-LAN peer cannot access them. Record which checks actually ran; no unit tests, no customer release or live deployment inferred from source. Restart existing admin process on operator host to activate.

**L.27 startup resilience addendum (2026-12-20):** Actual launch under Node 24.24.0 on a constrained Linux host reaches the listen callback, then node:os networkInterfaces() throws ERR_SYSTEM_ERROR (uv_interface_addresses error 1), terminating the process. The interface enumeration is informational only; catch exceptions from enumeration, report "LAN address discovery unavailable; use this host's 192.168.0.x address if configured." and continue serving with unchanged socket/Host/Origin gate and Ollama endpoint log. A host with zero discovered LAN interfaces (successful enumeration) keeps its distinct no-address message. Do not let optional startup display obstruct the actual service. This repairs the previously unobserved platform behavior; no policy or access expansion.


## L.28 — Durable hosted release archive and automatic delivery (2026-12-20)

**Metadata:** SM-DIST-ARCHIVE-01; operator Robin; project SanctissiMissa v3; baseline e9d30fd797f7b899438e7b9554b20278f4b70e9a; authorized by “You need to do a new build run to make sure it adds all platform artifacts as a subfolder and adds to GitHub releases automatically without losing or deleting anything” and “we are using GitHub actions runner hosted for builds until further notice. There is still no forgejo”; architect → checklist → independent coder → reviewer; CC12, CC14, global Rules 0a/0aa/0ab; KStore key SM-DIST-ARCHIVE-01. This explicitly authorizes one new hosted build despite prior bookstore build hold. No self-hosted runner dispatch, Forgejo, production deployment, Play upload, customer changes or payment claims.

**Observed flow:** build-all-platforms.yml calls hosted-native.yml → shared build_all.sh / scripts/release.py reserves one epoch-derived stamp on master and builds web, Linux, Windows, macOS, and signed Android in their own checkout under dist/v<stamp>/, with per-file links. The workflow uploads five platform artifact bundles and separate raw APK. publish-verified-release.yml downloads these into project-root dist/v<stamp>/ and scripts/publish_verified_release.py validates and publishes the complete prerelease but does not commit the canonical archive. GitHub master dist/ returns 404. Fix the publisher, not the web bundler dist-web or app code.

**Canonical archive:** After the source run and its existing exact platform manifests, asset identity, byte count and SHA-256 validations pass, publish the matching non-latest GitHub Release with original filenames (including raw APK, AAB, native symbols, all desktop and web packages, five manifests and checksum file), and verify every remote asset and tag. Then preserve all files within dist/v<stamp>/ on the hosted publisher checkout; commit back the complete durable inventory, actual ordinary Git blobs for all files smaller than 100,000,000 bytes, the five manifests and checksum file, plus one stamped `sanctissimissa-v<stamp>-archive.json` (schema 1; product, version, reserved revision, source run ID/URL, GitHub Release URL, exact sorted entries filename, bytes, sha256, storage "git+release" or "release", and asset download URL). The archive inventory is also a GitHub Release asset; create it deterministically before upload, using canonical tag and filename URLs, not a subsequently allocated release ID, and include it in exact remote asset verification. Checksum file covers the five manifests plus 12 platform binaries, inventory records them and checksum, with no circular self-hash. Only oversized binary payloads are excluded from Git using a per-version .gitignore containing precisely their relative filenames; their original bytes are durably retained as Releases assets, not replaced with fake binaries or LFS pointers. A clean checkout contains the archive index, small artifacts, and links; oversized bytes must be hydrated by authorized download of the exact tag/asset into the version directory and SHA-256/size verification before use. Document this in tracked dist/README.md, without replacing an existing README. No archive or GitHub Release asset may be deleted, overwritten, clobbered, or force-pushed. Prior version dirs and root stamped links remain unchanged.

**Current links:** In the combined publisher checkout create a relative symlink dist/<stamped-filename> → v<stamp>/<stamped-filename> for each payload, manifest, checksum and archive index; verify each resolves to same bytes before staging. A tracked link for oversized payload may be dangling in a clean checkout until its verified asset is hydrated; inventory is authoritative for its location. Create/update dist/latest → v<stamp> only for the newest complete reservation; compare reserved Git ancestry using existing latest archive revision (leave latest unchanged if its chronology cannot be established or candidate is older); ordinary directory or unrelated link is a conflict, never remove an existing archive. Only the latest pointer may be repointed, without moving/deleting any version directory. Existing same target links/bytes are reused, conflicting entries fail visibly. 

**Commit and concurrency:** retain checkout credentials only for this trusted hosted publisher with contents:write; set bot author; stage only the new version's allowlisted files, per-version ignore, stamped root links, README if absent, and latest pointer if appropriate; verify staged paths, no deletions, only latest may be modified, no large Git blobs or LFS. Commit after verified release, push normally to master (no force, reset or deletion), verify remote master contains archive commit and exact tree. Use publisher-wide archive serialization; if another agent advances master, fetch and rebase the scoped archive commit onto it only when nonconflicting, never replace concurrent content; leave verified Release available and explicit incomplete archive evidence on unresolved conflict. No Git work outside authorized repo. An existing tracked version must be handled idempotently: read index, verify its exact source/run/version/revision, verified GitHub Release including archive index hash, tracked small file bytes and root links; skip downloads and report success only on complete match. Existing mismatches are retained and reported, never overwritten. Retrying publication of an already built run must reuse its stamp and verified bytes. Candidate release remains non-latest and no production deployment is implied. Archive commit can contain Git-backed binary blobs; release holds every original asset regardless of size.

**Acceptance:** architecture/checklist commits precede implementation; read exact source and compare to this contract. Execute the real GitHub-hosted five-platform canonical master workflow via manual dispatch (one new actual build stamp from build driver, not manually edited); await/inspect every job and automatic publisher. Verify GitHub master dist/v<stamp>/ files/links/manifest size and hashes, Release tag targeting reserved revision and complete asset inventory incl raw APK, AAB, symbols, Linux 3, Windows 4, macOS and web, manifests/checksum/archive index; compare preexisting version paths and older releases before/after. If any step fails, preserve successful artifacts and report exact failed job, fix recoverable defect through architecture/checklist; never claim completed build from reservation alone. No unit tests. No Forgejo or self-hosted work. No further app builds beyond this requested verification absent operator direction.


**L.28 compiler-boundary recovery (2026-12-20; SM-DIST-ARCHIVE-01A3R):** Actual hosted run 50692976589, reserved v3.11.63470 at e7a16ea23ef341fe9da3f9ef4c3f15404c6c3bf7, failed identically on all five native/web lanes in root `npm run build:vite` before any binary was made. Root tsconfig includes tests, and their transitive imports include bookstore service source; root locked @types/node 26.6.12 does not export JsonWebKey while bookstore's @types/node 22.20.x does. Both exact installed type declarations export `JsonWebKeyInput` with key field matching createPublicKey's expected JWK, so in services/bookstore/src/identity.ts import `type JsonWebKeyInput` from node:crypto and set `export interface JwkKey extends JsonWebKeyInput['key']` only via named alias `type JsonWebKey = JsonWebKeyInput['key'];` (interface extends alias). Replaces previous §L.26 narrow type-only fix, with no casts, disabled checks, dependency downgrade or change to runtime JWT verification/authorization. The other errors TS1294 lines 65–66 arise because WebhookSyncWorker constructor uses TypeScript parameter properties disallowed by root erasableSyntaxOnly; declare explicit private readonly repo and bridge fields, accept ordinary repo/bridge typed constructor params, assign both in body. Retain all logic and order, no runtime behavior changes. Do not remove tests from root tsconfig, alter compiler flags, add unit tests, or touch other source. Read entire two files and validate the common type declaration with both locked Node type surfaces, semantic exact-diff review, type-check (no emit) where possible, then one fresh GitHub-hosted full matrix as necessary to finish the original archive verification; original failed stamp remains distinct and recorded, no deletion or overwrite. No new build if source is not repaired. Retain old release v3.10.63408 and failed attempt receipts. Update both docs and Admin-Manual log; no local/native builds or Forgejo.


## L.29 — Subway-map interaction rehabilitation (2026-12-22)

**Metadata:** SM-MAP-HOVER-01; project SanctissiMissa v3 Lite; operator Robin; baseline master 8519806e465b4e56f99f31949753d463895f8c45; source screenshot v3.7.58388 localhost:3000; KStore key SM-MAP-HOVER-01; owner architect / independent coder / reviewer; authority operator's 2026-12-22 screenshot and explicit interaction repair; status target, not runtime acceptance. Scope: existing Holy Mass full map and persistent Mass strip, shared explanation controls and Mass Reference navigation; no new release/build, payment, database, version, Office or Scripture behavior changes. Operator's actual on-disk checkout and lock were not mounted; branch is a canonical-source candidate, not a claim of repair on that machine.

**Behavior graph observed:** App → MapStrip → massMapGroups/massAccordionStations → massOrdo/readerAnchorsForDay → onStation → reader; App → SubwayMap → TeachingStationRow → LiturgicalExplanationControl; reEdification → massSpecials.gloriaOmissionReason → same omission predicate used for text rendering. MapStrip expands only in onClick, placing every child horizontally in a clipped x-scroll viewport; its route groups have fixed intrinsic widths even when the strip has spare width. SubwayMap's delegated hover selects only button.vstation with data-sid, but replacement teaching controls have no station id and only a native title containing the short message. LiturgicalExplanation uses showModal and stops backdrop click propagation without closing. Existing stationLore, stationIncipits and Mass Reference corpus are the sources for teaching; retain them.

**Closed UI contract:** Preserve Latin names, current-position/pulsing ring, gold/red route colors, all real day-specific station eligibility, current day/rank, whole vertical map and horizontal scrolling on narrow viewports. The collapsed strip spans the available rail-to-right width, main groups sharing spare width evenly, context cards and Full map retaining their natural widths; if content exceeds width it scrolls horizontally without clipping the last station. A hovered/focused expandable signpost exposes its children immediately; one active expansion, no navigation merely on hover. The fixed canonical group order defines orientation (zero-based even down, odd right; Canon is a singleton and directly navigates); thus Incipit drops down in a vertical station list and Introitus opens right in a horizontal station row, Lectio down, Offertorium right, Praefatio down, Communio down, Conclusio right. Panels appear as a connected branch beside/below the signpost, not a stretched main route; use a portal/fixed layer to escape strip clipping, preserve stable signposts, viewport-clamp placement and allow panel scroll if not enough room. On narrow screens right branch may wrap/downshift and scroll rather than disappear. Hover handoff remains open while pointer enters panel; short delayed dismissal when leaving both; keyboard focus within stays open. Tap/click toggles a pinned panel, Escape/outside click closes, date/view changes close; keyboard Enter/Space works, active child focuses/indicates current step, no touch emulated hover opening. Keep group label callout (e.g. Incipit = opening prayers) accessible within branch heading and on keyboard. Do not add a second independent station-eligibility model.

**Teaching interactions:** On both maps every station exposes the existing stationLore description and bilingual day incipit on genuine pointer hover or keyboard focus, including inactive stations with available lore (activation opens teaching instead of dead reader jump). Use Mass Reference article summary as fallback; direct click/tap on active reader stations stays navigation. Long-press (touch, approximately 500ms, cancel on movement/scroll/up) and right-click open a scoped context menu with “Read the Mass” only when actual reader anchor exists and “Mass Reference” using articleForStation; suppress synthesized click after long-press, no native duplicate menu. Enter/Space ordinary activation; Shift+F10 / ContextMenu keyboard opens same actions; dismiss outside or Escape, return focus. Existing App referenceArticleId/setView('reference') is the navigation target, wire callback into MapStrip/SubwayMap; no fake articles. Group label definitions use group meaning and existing station lore. Explanation buttons including omitted Gloria, Gloria Patri (shorter doxology means formula of praise to the Trinity), liturgical color, and adjacent explanations show a visible custom hover/focus callout containing message and significance, not just native title or repeating the generic label. Clicking/tapping opens existing rule dialog; right-click/long-press opens teaching context menu with “Read explanation” and actual reader/reference destinations where available. Backdrop pointer-down and pointer-up/click outside actual dialog bounding rectangle dismiss, inside interactions do not; Escape and Close still work and restore trigger focus. Protect click-through and text selection. All teaching content remains offline from canonical corpus and reEdification, no speculative external content. For explicitly omitted Gloria, retain code explicit and existing precedence and rendering predicate; enrich the explanatory message for an explicitly omitted Advent temporal Mass with the selected Advent temporal context and the rule of festive hymn omission; similarly distinguish explicit Requiem, Septuagesima, Lent and ordinary temporal feria only when context proves it. An explicit sanctoral/vigil result stays explicit rather than inferring from season alone. Keep greater and shorter doxologies distinct.

**Acceptance:** inspect real npm run dev for 2026-12-22 (Feria III infra Hebdomadam IV Adventus) at desktop width like screenshot and narrow touch viewport; full strip centered/spaced, first two expansions down/right, hover panel traversable, touch toggle, current indicator stable and final stop reachable. Hover omitted Gloria on both maps, actual date context explains why without opening dialog, click opens rule, outside click closes without navigation, inside remains, Escape/Close work. Hover Kyrie, Introitus, Incipit, Gloria Patri/doxology, and inactive stations; verify click/tap reader or teaching and right-click/long-press context actions navigate to actual matching article/anchor; no phantom stations or accidental activation. Compare a festal date with prescribed Gloria and a non-Advent omission using real calendar/corpus. No unit tests. Verify before merge; do not claim the user's localhost fixed without checkout synchronization and observed dev behavior.


### L.29.1 — Principal stations remain on the rail (operator clarification 2026-12-22)

**Metadata:** SM-MAP-HOVER-02; SanctissiMissa v3 Lite; operator Robin; baseline candidate d810761244d3fd65f8eb48a25bfc82b537e49575 / draft PR #19; architecture → checklist → independent coder → review; KStore key SM-MAP-HOVER-02; supersedes L.29's eight condensed signposts and their group-expansion model only. No build/version/database/payment changes. The operator clarified that Introit, Kyrie, Gloria, Oratio and other principal sections must be visible without expansion, even when the rail scrolls. Smaller parts, antiphons and Propers unfold at their respective liturgical positions. Retain the already implemented teaching/context/backdrop behavior.

**Closed rail projection:** Derive from the current eligible/teaching station sequence (massAccordionStations → canonical MASS_ORDO) rather than grouping principal stations. Main rail in canonical order: Incipit (iudica identity), Introitus, Kyrie, Gloria, Oratio, Lectio, Evangelium, Credo, Offertorium, Secreta, Præfatio, Sanctus, Canon Missæ, Pater noster, Agnus Dei, Communio, Postcommunio, Ite missa est, Ultimum Evangelium. Render all eligible principal stations and teaching-replaced omitted/substituted principal stations without hover; no collapsed parent hides one. Omitted Gloria/Credo keep their teaching control and position, not reader navigation. The main route scrolls horizontally as needed; equal spare-width growth when available; keep current step and scroll-to-active behavior. Preserve gold/red segments; canonical sequence, no invented station anchors. Explicit subordinate map: Incipit → Asperges (when actually prescribed/available) and Confiteor; Oratio → Ember lesson/gradual/collect when actual day anchors exist; Lectio → selected Graduale, Alleluia, Tractus, Paschal Alleluia, including teaching substitution; Offertorium → Lavabo, Orate fratres; Postcommunio → Super populum when applicable. Pater noster and Agnus Dei are distinct principal stops, not grouped under Communion. Last Gospel distinct. For a subordinate current station, highlight its principal parent on collapsed rail and child within open branch; don't change current reader identity.

**Actual day content on hover:** On each principal proper (Introitus, Oratio, Lectio, Evangelium, Offertorium, Secreta, Communio, Postcommunio) and each eligible subordinate proper/chant, present actual selected-day bilingual text at that same stop: antiphons under Introitus/Offertorium/Communio; Collect under Oratio, readings under Lectio/Evangelium, Secret under Secreta, Postcommunion under Postcommunio. Additional numbered propers (Oratio 2/3, Lectio 2, Secreta 2/3, Postcommunio 2/3) only where real reader anchors and nonempty selected-day text exist, under base parent and in numeric order; no fabricated headings/verse/translation. Use massTextsForDay plus selectedMassRule and massSpecialsContextFromDay/applyMassSpecialsBilingual, paired with readerAnchorsForDay and stationAnchorFor; extract text actually rendered by same reader rule, not generic sample or Sunday's unfiltered incipit. Return Latin/English independently; full short antiphons/prayers and bounded scrollable full texts for longer readings, normal line breaks, no raw directives or fabricated translations. Avoid duplication of a fallback chant that shares an anchor (one actual text card, relevant station labels remain). Every actual numbered anchor card may jump to reader by onStation({...parent,sectionKey:actual anchor}) without introducing a new global station identity. Hover/keyboard focus on principal with actual text, subordinate stations or adjacent teaching opens attached branch (down/right alternating by canonical main station index, clamp on wide, narrow down), not a duplicate detached tooltip. Branch includes station meaning and relevant adjacent explanation e.g. Gloria Patri at Introitus; ordinary principal with no subordinate/personal proper retains standard lore/incipit callout; omitted Gloria retains specific hover and rule dialog. Hover over eligible subordinate reveals full actual proper in that branch or its own visible hover callout; on tap/click a separate accessible chevron on expandable principal pins/toggles branch, while primary station click/tap still jumps to actual reader or opens teaching. Touch and keyboard must be able to reveal content without navigation; no nested interactive buttons. Panel pointer travel, outside dismissal, focus, context menu, pinning and header stability remain L.29. Full vertical map keeps existing station order; for actual propers, its hover shows selected-day bilingual text or a bounded preview with direct reader action; no regression of omitted teaching. No source-level removal of existing reference or day content. 

**Acceptance:** With no interaction, see Introitus, Kyrie, Gloria (omitted but marked on Dec 22), Oratio and the rest of the principal rail via horizontal scroll; no arbitrary eight-entry collapse. Hover Introitus/Offertorium/Communio on two distinct dates and compare their antiphons to actual reader; hover Oratio, Secreta, Postcommunio and actual commemorated additional prayers; hover Lectio for applicable chants (not inactive alternatives) and displayed reading; touch chevron reveals without jumping, normal station tap navigates, right-click/long-press retains real context actions. Ensure date switch replaces all texts, conditional omissions remain, reading active child reflects parent, scroll can reach last Gospel. Use actual approved database and real npm run dev; if unavailable document source-only verification, no merge or release.

## L.29.2 — Reference mode rail and blank-viewport regression containment

**Metadata:** 2026-12-22; project SanctissiMissa v3 Lite; owner Robin; KStore SM-REF-01; baseline 84529309cca11b9fed9642e0bf22b65ec7499ae4, draft PR #19; status target, not verified. Operator on Vite v3.7.58388 selects Mass Reference and immediately sees only app background; sidebar and masthead gone; article never appears. 37 article corpus present, shared monolingual projection valid in source. No exact runtime exception obtained; no attribution to a specific cause without reproduction.

**Same railway, distinct mode:** In App and MapStrip reuse the L.29.1 principal-station and subordinate hover/tap geometry, spacing, scroll and alternating branch behavior; Reference is visually distinguished by a persistent literal “Mass Reference” tag and a distinct teal/cyan dual-line palette, with adequate contrast in light/dark themes; modal/portal branches inherit mode styling. Missal remains gold/red and unchanged. Reference's route reads MASS_ORDO plus articleForStation (all reference articles, independent of daily availability); do not treat an omitted daily Gloria or inactive seasonal chant as absent from the reference guide, and do not inject daily propers/omission callouts in Reference rail. Click/tap a station selects its article in the same view; hover gives station meaning and children; long press/right click uses real reference/context navigation. Reference article selection (sidebar, rail, glossary link, existing initial entry and share route) synchronizes active station via a parent selected article ID; introductions have no synthetic active liturgical station. Existing “Open … in Missal Reader” article action remains an explicit exit. A mode tag does not replace the existing layout. Reference and non-reference rails each retain their own behavior; no day, corpus or entitlement alteration.

**Containment and diagnosis:** Trace first-mount exceptions using existing diagnostics. Wrap route body including the reference rail when active in appropriately scoped React error boundary/boundaries so an exception cannot remove persistent sidebar and header. Error state names affected surface, offers retry and a real return to Holy Mass/Missal; emit actual exception/stack via existing diagnostic capture, not a fake empty reference or silent error. Reset when leaving/re-entering or retrying. Keep SectionReader functionality, all articles and citations. Review sidecar decode: corrupt document_anchor JSON currently throws during forAnchor when enumerating rows; protect this field's decode only, report row id and error without private content, retain row and original stored data, treat unreadable optional document location as unavailable in memory; do not mutate DB or suppress other errors. This is a source-confirmed vulnerability, not verified as the operator's crash. Inspect potential independent first-render failures; only fix demonstrated source defects or clearly documented resilience. Real acceptance requires reproduce with approved DB and operator's persisted data if necessary, open Reference without blank on desktop/mobile, select intro/each relevant station including Gloria on omission day, sidebar active synchronization, switch Reference/Missal repeatedly, compare toggle, annotations/Listen/context menu, inspect actual console and diagnostic capture. Do not claim root-cause repair unless reproduced and verified. No release build or merge pending runtime verification.

## L.29.3 — Haydock/library blank viewport and 63-work multi-representation ingestion

**Metadata:** 2026-12-22; project SanctissiMissa v3 Lite; owner Robin; KStore SM-LIB-01 and SM-INGEST-63; prior §L.29.2; after repair of both reference and library reader, before the requested ingestion; status target. User reports Bookstore → Haydock Reader also leaves full viewport blank. It and Mass Reference share SectionReader; this is evidence of a shared candidate path, not proof of a common exception. Candidate current catalogue seed contains 68 works; editions.json has five entries C002/C004/C031/C032/C052. The 63 remaining IDs are the set difference; reconcile exact edition and full-text coverage independently (catalogue metadata is not proof of complete package). Preserve Haydock free.

**Shared reader repair:** Investigate common monolingual SectionReader render/commit, annotations/sidecar, TTS, data projections and viewer-specific LibraryReader async install/load/progress; isolate fault with actual errors and actual source data. Reuse L.29.2 boundary design at LibraryReader route, keep application sidebar/masthead (and real My Library return) visible, retry actual edition load rather than substitute text; diagnose malformed content before projecting; no silently accepted partial edition or fabricated text. Existing shared reader, annotations, audio, study tools, bookmarks, table of contents retained. Fix confirmed common code in the single implementation, not forked reader copies. Verify Haydock via Bookstore and My Library, real content and verse navigation, reload/resume, Reference intro and articles, switch across all reader routes, capture/log actual errors, compare legitimate loaded edition to source. No ingestion dispatch before both reader paths pass real acceptance; do not change entitlements or overwrite approved corpus to diagnose blank window.

**Complete 63-work ingestion (subsequent phase):** Reconcile stable catalogue IDs (68 total, 5 existing edition records, 63 unrepresented; count exact IDs and verify ready/complete previous editions). No partial work, invented text, silent source substitutions or missing rights evidence. Work pipeline: acquisition/clearance → full exact source archive/provenance lock (edition, URL, hashes, rights evidence, source locators and source authority) → normalized full reader edition retaining headings, original order, paragraphs, Latin/English where actually supplied and stable block/section IDs → versioned pack manifest/hash → shared graph, FTS and vector indexing → source-linked commentary and original editorial analysis → integrity checks and actual reader, graph/vector data QA → publish complete rights-approved editions. Existing LS edition schema and source/archive contract, §7.7 interpretive layer and shared embedText pipeline are normative. Existing ingest-edition script currently only recomputes bundled metadata, not a full source ingest; extend pipeline additively, avoid misleading readiness. Per-edition graph uses same nodes/text_blocks/edges/embeddings/search schema, versioned downloadable/module data without overwriting canonical base. Use the existing stable reader anchor grammar `book:<editionId>/<sectionId>` and `book:<editionId>/<sectionId>#<blockId>` (do not introduce a second spelling); section and work hierarchy uses HAS_SECTION, explicit source-backed Scripture citations CITES, original source commentary COMMENTS_ON exact target block/verse(s), themes INSTANCE_OF only with evidence. Store original-language and English independently, one vector per atomic retrievable paragraph/clause and per source-attributed commentary/editorial record, existing embedding dimension/model/version. Preserve full source text and stable source locator, no chunk substitution. Editorial records are explicitly distinct from historical source commentary, with original authored text, author/editor or model provenance, reviewed/unreviewed status, source and target anchor(s), citations and version; not falsely attributed to historical author. Graph links for editorial commentary use COMMENTS_ON to passage(s), CITES to evidence, with explicit provenance metadata; vector index commentary separately and in same query scope with filters. Source text, source commentary and editorial interpretation remain separately identifiable in UI and companion retrieval.

**Post-release companion integration (ROADMAP item 4; not part of the Christmas release):** Companion uses actual licensed installed/local edition/module retrieval through existing corpus vector/graph query contract (adapt rather than duplicate existing §7.7), explicit scope by work/edition/source/authority, graph expansion and source-attributed vector ranking with stable anchor links back to reader. Show cited evidence and distinguish direct source vs generated editorial synthesis, allow commentary discussion; no assumed authority from semantic similarity alone, do not claim attribution without source linkage. No mixing paid content into ungated base, no partial published books, no LFS. Produce per-work manifest and ingest totals (complete bytes/sections, graph nodes and typed edge counts, vector count/dim/model, source commentary/editorial coverage, unresolved links, actual pack hash, publication status) and reconcile all 63 stable IDs with existing five. Verify SQLite integrity, valid FTS/vector records, resolving edges, actual reader and graph/vector data queryability across works (no chatbot feature implementation or chatbot-answer acceptance required for this release), preservation of existing corpus and included Haydock. Publish only complete cleared editions to normal asset delivery, record artifact and source provenance; no release dispatch merely from planning.
 
**Ingestion evidence clarification (2026-12-22):** The currently bundled Haydock edition is explicitly a curated selection (5 sections, 11 blocks, 3,467 text characters), not complete Haydock, despite an existing edition descriptor. The 63 missing catalogue works are not the whole completeness problem: audit the five existing entries and complete any partial edition before claiming a whole library. Preserve existing included selection and stable references during additive full-edition upgrade, keep Haydock permanently free, and do not treat a descriptor or curated extract as a complete publication.

**Operator release-scope decision (2026-12-22; Christmas 2026 release):** SM-INGEST-63 is in the current release scope, targeted for publication before December 25, 2026 (Toronto time), not a post-release roadmap item. After repairing and validating Mass Reference and the Haydock/Library reader, ingest all 63 unrepresented complete works and audit/complete the five existing edition records. The release deliverable includes full reader editions, their actual graph and vector representations, source commentary and separately attributed editorial commentary in both representations, with stable provenance and queryable data prepared for future companion retrieval according to §L.29.3. Actual chatbot integration, querying through the chatbot UI and grounded answers belong to post-release ROADMAP item 4, not to the Christmas release. Prepare source/rights/provenance and manifest reconciliation in parallel with reader acceptance where non-destructive; no partial works, fabricated commentary, or unverified completion. Keep post-release ROADMAP items 1–4 separate (including the advanced workbook/6DoF explorer). Target date is a planning requirement, not evidence of a completed build or publication.

**Operator correction (2026-12-22):** Data readiness for future chatbot retrieval is in scope; building/enabling the chatbot's new library retrieval integration is not. No new companion integration or chatbot-answer verification is a release gate.

**Operator integration correction (2026-12-22):** Use one shared `master` development lineage; integrate this repair candidate now with full history, preserving the separate ROADMAP commits. `master` is reserved at v3.13.65424 (3ff0e45f46ccfee03f3c5bb126b583bfb980f382) before integration. This replaces the earlier prohibition on merging before live verification solely for development integration; all semantic/live verification, ingestion and actual release acceptance gates remain open. No automated release or build merely from merge. Retain old artifact v3.12.63476 unchanged. Future source edits use canonical pre-edit stamp/coordination, no long-lived divergent PR branches.

## L.30 — Traditional Light and shared real Kokoro runtime

**Amendment metadata:** date 2026-12-22 (America/Toronto); project SanctissiMissa v3; canonical master; pre-edit reservation v3.14.66012 / 71f5fd0029bae0b5dfad542c8aa178aec90f5363; operator request: traditional light as fresh-install default, working Kokoro with shared storage on every target, then signed release matrix. Status: planned, not accepted. Supersedes previous hold on build solely once these changes are verified; bookstore/data gates remain explicitly unresolved unless evidenced. Responsibilities: architect → CHECKLIST.md → delegated coder → integration/release review.

### L.30.1 Traditional Light
Add traditional family with warm cream paper, dark ink, muted red rubric, restrained rules, serif reader, and no imitation of an existing publisher's artwork. Fresh preference defaults to traditional/light/glass off; existing valid saved preferences remain intact. Supply both light and dark token palettes, respect liturgical colour and Reference/Missal distinction, preserve navigation, anchors and accessibility. No application-wide typography or content rewrite.

### L.30.2 Kokoro
The former model-ready flag does not establish synthesis: actual engine must invoke Kokoro ONNX inference, produce 24 kHz PCM and play that audio, never silently substitute system SpeechSynthesis while presenting Kokoro. Use pinned Kokoro JS 1.2.1 and Transformers 3.5.1, portable WASM, CPU single thread where isolation is unavailable; explicit runtime failures, progress, cancel/stop, pause/resume, chosen voice, actual waveform clock; word timing is estimated unless real alignment is supplied. Retain existing consent and offline capabilities. Model source onnx-community/Kokoro-82M-v1.0-ONNX pinned revision 1939ad2a8e416c0acfeecc08a694d14ef25f2231, quantized ONNX 92,361,116 bytes SHA256 fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478. Include config/tokenizer/voices and runtime assets; verify manifest, sizes and SHA256 before ready; cache misses transparently retrieve exact revision when online. Do not delete earlier assets. Native storage is a real filesystem adapter, not IndexedDB masquerading as one: desktop share a consistent per-user mba.robin/shared-assets directory across products; Android use persisted Storage Access Framework grant for user-selected shared mba.robin folder, with explicit platform/permission status, not broad storage permissions. Browser/PWA use browser-managed storage where no shared native directory is available, disclose origin isolation and optionally user-granted directory where supported. No cross-device sync implied. Native read and write use bounded transfers, validate paths and atomic completion/integrity. Offline reuse after restart, no repeated downloads for verified shared bytes. Retain non-Kokoro speech as separately named explicit alternative only.

### L.30.3 Acceptance and release
Manual/integration acceptance on Android signed APK, desktop Tauri build and MSI-style npm run dev/browser: select voice, obtain verified assets, hear real Kokoro audio, pause/resume/stop, reload offline and verify reuse; test denied-folder and corrupted/incomplete download states visibly; inspect fresh traditional light and retained custom selection. No unit tests. No build before implementation/integration checks. Trigger canonical GitHub-hosted release matrix (APK tested before AAB), publish APK/AAB/AppImage and symbols plus other supported platforms under versioned root dist/ convention, preserve history, SHA256 and real bytes, canonical signing, Release assets >100 MB, no LFS, no dummy links. Report actual CI and acceptance separately; no claim of working all-platform until evidence.

### L.30.4 Development cold-start refinement
Metadata: 2026-12-22, canonical master; pre-edit reservation v3.15.66027 by Actions run 51127324798. Real browser controller smoke revealed Vite first worker import can trigger a full dependency-optimizer reload on a cold dev cache. Pre-optimize the exact already-pinned `@huggingface/transformers` and `kokoro-js` packages in `vite.config.ts` using `optimizeDeps.include` ahead of worker configuration. This affects development server dependency discovery only, not the release bundle. Cold real browser playback without optimizer reload is required. The already-dispatched release uses the previous immutable source revision; do not imply this dev-only refinement changed its binaries.


## L.31 — Organization-wide model asset reuse (2026-12-22)
**Metadata:** authority Robin 2026-12-22; source lane 3.16; supersedes L.30.2's Kokoro-specific shared-assets path only; canonical Admin-Manual shared download convention. Status: implementation and real device acceptance required. Scope: model discovery and acquisition, not speech synthesis replacement, commercial content, or new engines. The existing `KokoroTTS` engine stays release default, with existing voice selector. Future model catalogs may offer installed compatible models and explicit first/additional downloads, including expressive/cloning and trained Latin TTS. A model need not be unique across the organization: equal verified bytes must not be downloaded twice; different compatible models/quantizations may coexist.

The canonical reusable model file identity is `{repo,path,sha256,byteLength}` (repo owner/name, relative upstream file path, lowercase digest, complete byte count). Public shared folder: `mba.robin/models/sha256/<sha256>/<basename(path)>`, `meta.json` containing `{bytes,fileName,completeAt}` and `.complete` marker only after verified publication; `models/hf/<owner>__<repo>.json` containing `{repo,files:{[path]:{sha256,bytes}}}`. This is the existing cross-product model-store layout. Windows primary LOCALAPPDATA/mba.robin, Linux/macOS per-user data parent/mba.robin, Android user-authorized SAF mba.robin root; browser supported user-selected mba.robin directory else honest origin-local fallback. No private bookstore payloads in model registry. Lookup exact digest and size locally before any network/consent gate, revalidate bytes before use, read prior L.30 shared-assets generations as compatibility fallback; publish only newly acquired verified bytes to the canonical registry, never delete previous files. Compatible, already-acquired assets are preferred; absence/corruption triggers missing-file-only acquisition. Keep existing per-file pinned model manifest and worker. Files available via native bridge bounded at 256 KiB per IPC chunk; model operations validate every repository/path component, SHA-256 and length. Model writes stage, verify, then publish content and metadata; commit marker last, merge existing repo index without discarding unrelated files; recheck valid existing file before publication. Android grants remain explicit and per app. Browsers lacking shared directory access cannot claim cross-app discovery. No new unit tests; real offline cross-app model reuse, playback and signed multiplatform release acceptance remain distinct checks.


## L.32 — v3.17 source reservation / next automatic release: restore full Android parity and close December 22 integration

**Metadata:** 2026-12-22 America/Toronto; operator Robin; project SanctissiMissa Lite; KStore SM-RELEASE-PARITY-20261222; canonical master; pre-edit source reservation 7885d9d111c7e3fb053f5f3983422fb071b0ff6e (3.17); baseline built 3.16.66214, revision c54c7e58e9c9ae4905b5aed4940ce7fd2af7aff0; issue #21; architect → checklist → delegated implementation → review; current status target, not accepted. Preserve all December 22 integrated source and prior artifacts. No manual version suffixes, unit tests, source deletion, LFS, or debug builds.

**Release identity:** A source reservation before edits is a MAJOR.MINOR without build suffix. Automatic canonical build reservation on current remote master must increment MINOR again (even pending source reservation), derive BUILD from existing epoch-minutes stamper, mirror exact version/code across all platform manifests, and push immutable stamp before compilation. Never reuse a prior build version even after failure; a concurrent head change must be reconciled or refuse a stale lease, never overwrite. The successful build uses that reserved incremented version; latest artifact pointer advances only after successful verified publication, no post-build rewriting of signed packages. Preserve old stamped versions. A user must not manually edit build suffixes or trigger individual stamping commands to release.

**Android parity:** Play previous bundle 3000005 (3.5.58288) had four ABIs; 3000016 (3.16.66214) was ARM64 only (phones 12,729→9,183; tablets 6,992→5,091; TVs 8→0). Hosted workflow 95aebbaf and canonical driver 1a4e4a2 changed target set; disk optimization 0aed1bb retained it. ABI set is exactly arm64-v8a/aarch64-linux-android/aarch64, armeabi-v7a/armv7-linux-androideabi/armv7, x86/i686-linux-android/i686, x86_64/x86_64-linux-android/x86_64. The same universal signed APK and AAB carry all four ABI native libraries; no architecture-specific distribution disguised as universal. Preserve existing Android manifest permissions, feature requirements, API 24+/target 36, package mba.robin.helloword and organization-wide keystore; no new permissions or key. Restore all target setup and Tauri target arguments in the canonical workflow and controller. Build native payloads with existing cdylib-only projection, LTO false, CARGO_INCREMENTAL=0, release debug symbols preserved separately. Hosted runner disk pressure is infrastructure, not justification for changing target set: separate ABI compile lanes when necessary; each lane uses same stamped revision/env/NDK r27 and exact frontend/corpus, collects actual JNI library and full symbol data; assembly uses the four verified inputs with Gradle universal flavor, not four separately named Play AABs. If one runner can fit all four with documented measured capacity, use the existing Tauri universal build. Otherwise use independent hosted per-ABI Rust lanes, feed one package lane via immutable artifacts and skip only Gradle Rust compile tasks whose inputs were verified; do not omit any native dependencies or use synthetic JNI stubs. Keep native ELF alignment, zipalign -P 16, apksigner and bundletool validation; inspect exact native ABI set and compare APK/AAB application .so payload size and hashes for all four, verify every ABI's symbol data and manifest identity. Publish truthful filenames android-universal-release.apk/.aab. Maintain compatibility when historical arm64 names are read. Produce signed APK first, actual install/upgrade smoke on appropriate emulator/device, then generate AAB with the same reserved revision and verified ABI inputs. Inspect Play device catalogue vs previous baseline; any unexpected coverage reduction remains a defect, not accepted parity. No production rollout or fresh build masquerading as the old version.

**Distribution vs archival inventory:** Customer Release contains original installer/download packages and distribution-only SHA256SUMS.txt; no standalone JSON, manifests, workflow files, workflow URL, internal revision/provenance, native-debug-symbols.zip or other debug artifacts. Repository dist/v<version>/ retains full internal inventory including JSON, full checksums, provenance/run receipt, native symbols; keep exact original SHA-256. For a symbol ZIP exceeding GitHub blob cap, preserve its logical dist path on the build/archive host and durable immutable parts each <95,000,000 bytes under dist/v<version>/ internal archive with deterministic order/size/hash manifest; reconstruct original bytes and verify total digest without LFS or public release upload. The explicit internal-symbol exception supersedes large-payload-to-Releases convention for symbols only. Do not delete or re-upload excluded assets from historical releases; v3.16 cleaned manually, manifest archive and source workflow still internal, symbols recovered by exact SHA; reconcile historical archived readback with existing cleaned list and customer notes without forcing a stale note or restoring excluded assets. Future current manifest/archive JSON records internal Git paths for JSON, symbol parts and distribution URL only for public payload, no dead URLs. Preserve historical immutable indices and append compatibility metadata if required. Separate exact full inventory checks from customer allowlist and public checksum; all supported platforms (Linux AppImage/deb/rpm, Windows EXE/NSIS, macOS dmg, web ZIP, Android universal APK/AAB). No MSI/MSIX. Dist symlink/latest advances after verified real package publication. Publisher rerun idempotently verifies only allowed release subset, full archive via internal tracked blobs or parts; never silently relax hash verification.

**Today's scope closeout:** Carry forward L.29/L.29.1 principal stations, bilingual hovered real proper/antiphon branches and glossary/context menus, omitted Gloria explanation/outside dismiss, L.29.2 Reference rail identical geometry distinct mode and no blank viewport, L.29.3 Haydock reader repair and real purchase/download delivery plus the stated complete 63 missing works and completeness reconciliation of existing five, full graph/vector/commentary data (not new chatbot UI), L.30 Traditional Light fresh default and actual shared TTS on desktop/web/Android, L.31 generic organization registry model reuse and choice compatible existing models or explicit first/additional download, Latin TTS future engine-neutral contract. Preserve legacy content, data, user settings, actual calendar corpus, permissions, billing and full texts; no placeholders/hypothetical clearance. Scope is all explicit today, but mark only real evidence; if any required source/rights or live acceptance not available, continue independent implementation and disclose specific unresolved gate rather than claiming completion. Existing source integrations are not evidence of live reader, paid purchase, native playback, all-edition ingestion or device parity. Keep ROADMAP future-only items deferred as already directed.

### L.32.1 — Automatic success-tail source advancement (operator clarification)
**Metadata:** 2026-12-22; Robin; Admin-Manual CC2 and mandatory pre-edit source stamp; source-reservation 3.17; release stamps fixed before packing. After the whole verified build-all and publication completes, the publisher/orchestrator automatically consumes the built stamp and reserves the next working-source MINOR on remote master using the canonical stamper and synchronized mirrors (actual epoch BUILD, not manual). Publish tracked source reservation and receipt, independent of immutable artifact stamp, tag, original hashes and versioned paths. Exactly one success-tail advancement for a matrix; no leg bumps individually. Compare-and-swap with master: if a competing reservation already advanced the source beyond this built stamp, verify the later receipt/version and preserve it, do not overwrite or bump repeatedly on publication retries. For actual source-identical rebuilds honor CC2 source identity and fresh epoch BUILD; no manual stamp or reuse of already published bytes as a new build. Record last verified artifact separately. Never advance the artifact current pointer for a failed build.

### L.32.2 — Engine-neutral model discovery in existing selection UI
**Metadata:** 2026-12-22; Robin; L.31 refinement for SM-SHARED-CHOICE. Existing general LLM model selector src/ui/ModelPicker.tsx, src/core/chat/models.ts and src/core/model-store/store.ts already exist; src/core/storage/sharedAssets.ts exact SharedModelFile point verification is not enumeration. Add generic compatibly typed descriptor registry (id, label, engineId, model purpose/kind, languages, source repo/revision, required SharedModelFile identities); adapters register only actually executable model sets, including current pinned Kokoro package/voices, not fictitious Latin or arbitrary GGUF-as-TTS. Probe known complete descriptor files with canonical verified shared store before network, with explicit installed/available/incompatible/permission state. On installed choose existing without download; explicit first/additional compatible model acquisition uses existing consent/download logic, preserve chosen ID/voice and never silently start network. Current engine supports English only; show existing supported model and voices accurately, future trained Latin or expression/cloning engine can register its own descriptor/adapter and reuse same store, not relabel Kokoro. Companion ModelPicker retains its real multiple catalog entries and local URL aliases; discover known digest from catalog/index and lookup canonical library before download even without local alias; no uncontrolled arbitrary model loading. Preserve large GGUF streamed/native lookup (do not buffer gigabytes into JS). Source exact compatibility, require file digest/size and marker; use explicit offline permission state. No new model inference runtime. Manual/integration test sibling-app installed file, no network requests, choose installed model, select an absent compatible model and explicit download, voice playback and restart reuse. No fabricated alternate model or fake Latin. 

### L.32.3 — Independent successful-build automatic increment
**Metadata:** Robin, 2026-12-22, SM-RELEASE-PARITY-20261222. The operator explicitly requires automatic version advancement at successful build, not a manual follow-up. Once all build legs and their immutable artifacts have been verified and durably archived/read back, reserve the next shared working-source version automatically before public release delivery (if the archive transaction is the publisher, execute its reservation before public upload). A delivery-only failure must not cause a successful build's version to remain reusable. Public release retries use the original immutable built stamp and preserve the already-advanced source. No per-platform increments; source advance must not rename or modify output packages or prematurely set the release/latest pointer.

### L.32.4 — Free full-source Haydock corpus reader (SM-LIB-HAYDOCK)
**Metadata:** Robin; 2026-12-22; architecture → checklist → coder; current 3.17 source reservation; L.29.3; KStore SM-LIB-HAYDOCK. Exact v3.16 archive missal.db has 20,249 Haydock commentary source nodes/text/vector entries across all 73 books, 20,609 COMMENTS_ON edges. Vendored 1883 provenance; existing C002 packaged extract (5 sections/11 blocks) is not complete. Implement an additive free corpus-backed C002 reader using existing canonical database, not a duplicated 20k block IDB/JSON package or changed DB. Query direct commentary nodes and text_blocks by exact stable Haydock key, group a chapter index by canonical book/chapter in Bible order, lazily retrieve one chapter's exact text sorted by numeric verse/key, avoiding duplicated graph edges; retain citation and actual graph key. Use existing SectionReader with active chapter only, full chapter navigation/index and existing study/progress/sidecar; retain stable edition identity and compatibility for sample chapter/block anchors where they correspond to underlying corpus; no destructive sample cleanup. Prefer corpus over stale sample; display explicit real error/retry if DB unavailable, not fallback excerpt presented as full. Free C002 opens from Bookstore/My Library without install/download/delete, preserve user state, label provenance accurately as 1883 source. No paid entitlement changes. Real reader opening, chapter selection, resume, sample bookmark navigation and 73-book/20,249-node coverage evidence; no claim that remaining paid catalogue is complete.

### L.32.5 — Opportunistic macOS output (2026-12-22)
**Metadata:** Robin; SanctissiMissa Lite; master; KStore SM-MAC-ON-REQUEST; operator clarification. Retain the existing Apple Silicon macOS DMG in the canonical all-platform recipe as an experimental, on-request artifact only. It is not a promoted or formally supported platform; no Apple Developer enrollment, notarization project, dedicated Mac rebuild or additional release work solely for macOS. Do not present a successful package compilation as actual launch verification or verified signing/notarization. If asked, provide the existing DMG with its actual architecture and verification status. Preserve existing build/archive and version automation.

### L.33 — Independent triple-ingestion of all 68 catalogue works
**Metadata:** Robin; 2026-12-22 Toronto; project SanctissiMissa Lite; KStore SM-TRIPLE-68; canonical master; architect → checklist → coder → per-book acceptance; status active. Operator requires book-by-book ingestion of all 68 IDs, including incomplete source works first, not only publishable editions. Preserve all existing release/current corpus, acquisition rights decisions and source files; no build dispatch or storefront exposure from this task. For each work keep stable catalogue ID and provenance; atomically prepare a work-specific SQLite package containing exact source text, ordered reader sections/blocks, full-text index, graph nodes and typed edges, and 512-dimensional vector records with explicit embedding model ID/provenance. A source fragment is ingestible internally but labelled incomplete; source missing is an explicit gap, not zero-content fake book. Source acquisition and license review remain separate gates for public delivery. No fabricated source, editorial attribution, citations, graph edges or embeddings. For known Bible, Haydock and Catena corpus use exact existing SQLite sources with original keys, text and real COMMENTS_ON links; copy/add cross references, preserve original reader anchors. For acquired documents preserve source file SHA256, headings/paragraphs, sequence, edition and exact text chunks; use structural graph + parsed actual explicit scripture references, with unresolved evidence recorded, not inferred theological links. Embed each atomic retrievable source block and separately attributed commentary via OpenRouter exact model `qwen/qwen3-embedding-8b`, requested 512 dimensions, approved after 0.6B endpoint returned HTTP 404. Use shell OPENROUTER_API_KEY first and organization Admin-Manual OpenRouter credentials.env when local .bashrc is absent (no output/persistence of key). Measure actual per-book wall time, request/token counts, reported provider costs USD, failed batches, vector shape/finiteness and input SHA. Batch/resume/checkpoint, respect rate limits, no silently different vector model. Hosted 8B index independent of existing offline model; query must use same model/dimension. Do not replace prior on-device embedding index; a separately compatible 0.6B offline index can be produced later, not substitute incompatible query embeddings now. Store internal work packages at project-root services/bookstore/acquisition/processed/<catalogueId>/, manifest/status plus immutable SQLite with graph and vectors; no public release, no placeholders for missing data, no LFS, avoid Git >100MB via bounded logical archive parts where needed or preserve exact packages in internal acquisition archive. Actual completeness/rights and graph/vector QA per book; future companion integration separate. No unit tests; verify real source hashes, SQLite integrity, actual model vectors and typed graph referential integrity. Track benchmark separately and actual costs; no unbounded automatic retries or duplicate embeddings.

### L.33.1 — Android-first CPU embedding contract (operator correction)
**Metadata:** Robin; 2026-12-22; SM-TRIPLE-68; supersedes L.33 hosted 8B model choice only. Canonical per-book semantic index MUST use official `Qwen/Qwen3-Embedding-0.6B-GGUF` revision 370f27d7550e0def9b39c1f16d3fbaa13aa67728, official Q8_0 GGUF, model SHA-256 verified from HF metadata. Offline 512-dimensional embeddings: llama.cpp CPU only (no GPU layers), last-token pooling, native output 1024, take first 512 and L2-normalize after truncation; no synthetic fallback and no 8B as canonical. Same model identity, pooling, normalization, input format and 512 contract for document and query. Source blocks plain, query instruction if chosen must be fixed/documented; v1 use plain text both, no hidden prompt. Official 0.6B model is unavailable through OpenRouter; user chose local CPU inference, no per-token API charges. The prior 4B/8B pilot is benchmark only, not canonical content vectors. Model staged in shared model location under exact digest; no model in public release or Git, respect shared model registry. Implement standalone Python CPU embedding server adapter/CLI invoking verified pinned llama.cpp CPU binary, localhost only, bounded context, no GPU, batch and resumable work execution; verify actual output/finiteness/norm, record timing and resource measurements; no external paid requests. For future Android app native query embedder use existing Tauri llama-cpp-2 native-inference bridge where supported (64-bit only), CPU offloading explicitly zero, lazy loading/unloading and background execution, limited threads/context with actual memory measurement, same exact model digest and vector policy; preserve current lexical/hash-vector retrieval as distinct compatibility path, never compare incompatible existing hashed vectors to Qwen vectors. No new app build now, do not claim Android runtime accepted without actual on-device measurement. Existing 32-bit APK compatibility remains; if native embedding unsupported, offline reader/FTS/graph still works and semantic Qwen query is unavailable until a tested compatible CPU engine. No mandatory model download for ordinary reading. Keep per-book triple-ingest data artifacts distinct from application runtime integration.

### L.34 — Build is the smoke test (operator correction)
**Metadata:** Robin; 2026-12-22 Toronto; KStore SM-BUILD-SMOKE; canonical master; architect → checklist → implementation; applies to new canonical release builds; supersedes prior mandatory emulator install/launch before bundling. A successful build means actual release-mode APK and AAB assembly and static artifact verification (existing package/version, all four ABI coverage and native parity, 16 KB alignment, single configured production keystore, SHA-256 and immutable archive checks); a failed build is a failed build. Do not provision or boot an emulator, nor require adb/device access, to assemble or record a build candidate. Build APK first, verify it statically, build AAB; record exact pre-bundle APK hash and require unchanged shipped APK. Receipt `androidApkSmoke` explicitly records mode build-only, install/launch not-run and version/hash; publisher accepts this exact policy receipt for new candidates, while historical actual passed smoke receipts remain valid. Never label an untested install as passed. Candidate publication and successful-build automatic version advancement continue; installation, functionality, purchase, deployment and Play promotion are separate acceptance, not inferred from build. No rerun of version 3.18; fresh canonical dispatch/reservation. Preserve existing platform matrix, dist and release asset rules.

### L.35 — PD Work Studio full-text acquisition, immutable staging and paid integrity (2026-12-23)
**Metadata:** project SanctissiMissa Lite; operator Robin; KStore SM-PD-STUDIO-20261223; canonical GitHub repository ID 1492372571, master; baseline 81b165ee5dca855d2d79f5656eef85741eb1b83d; pre-edit stamp 2cb66e17ac4cce04d8234824c96d2a11660e1cbb; architecture → checklist → coder; scope admin studio and bookstore publication/checkout gates, not app model registry; preserve prior content and entitlements.
**Observed:** tools/pd-ingestor/server.mjs POST fetch-pd passes any allowlisted HTTP body directly to transform; lib.mjs only strips Gutenberg boilerplate if present, accepts HTML and lets any nonempty text become an edition; writeIngestedPackage overwrites live package filenames without matching manifest. The four paid source packages are selected excerpts (C004 11 blocks in four books, not all 13; C031 9 blocks; C032 6; C052 5), regardless of matching digest. C002 is separately free corpus-backed per L.32.4; keep its legacy selection intact. Acquired Gutenberg C004/C031 exist in acquisition/inbox, with source hashes and rights/completeness separately pending in triple-source-register.json. Ollama /api/tags success does not prove /api/chat inference; UI picks first arbitrary model, server loses nested transport cause, failed messages contaminate chat history. Exact live host failure cannot be established remotely.
**Acquisition:** in tools/pd-ingestor/lib.mjs export fetchPublicDomainText(url, fetchImpl=fetch). Recognize Gutenberg /ebooks/<digits> and /ebooks/<digits>.txt.utf-8, resolve to https://www.gutenberg.org/cache/epub/<id>/pg<id>.txt; fallback only on 404/410 to /ebooks/<id>.txt.utf-8, no catalogue HTML fallback. Follow at most 5 manual redirects, validate every location HTTPS/allowlisted host/no credentials/nondefault port, 12 MB maximum actual streamed bytes, bounded timeout, UTF-8 fatal decoding (BOM allowed), text/plain or absent/octet-stream only if verified plain text. Reject HTML/XML markup, binary/control characters, and incomplete/missing Gutenberg start/end marker for network Gutenberg text; non-Gutenberg markup rejected with actionable instruction to use full-text plain text, not generic scraping. Respond source URL and final asset URL, bytes and SHA-256, actual source text. Preserve raw text (including metadata); remove only recognized Gutenberg header/footer for transformation. Legacy archived 1653 has distinct markers and stays in inbox for explicit review rather than pretending modern marker validation. Unmarked pasted plain prose may be staged for internal review; never infer complete/rights from text size.
**Transform/stage:** detect headings at standalone line/paragraph (BOOK/PART/CHAPTER/TREATISE/SECTION plus Roman/decimal with word boundary, English ordinal BOOK forms and Markdown headings), preserve all ordered words (headings retained as titles or blocks, including consecutive headings), split long paragraphs into at most 1500 character whitespace chunks without dropping words; explicit provenance required for write, no fabricated rights statement, no fake bilingual text. Canonical JSON digest. Validate stable edition ID; never overwrite any live package nor prior staging artifact. Stage exclusively at services/bookstore/acquisition/outbox/<editionId>/<packageSHA>/edition.json and optional embeddings.json with identical retry idempotence; review receipt records source SHA, requested/resolved URLs when supplied, completeness unreviewed and rights unreviewed, no change to catalogue. Separate official publication requires exact edition completeness and rights clearance; existing paid records held for new checkout until explicit full-text review bound to exact package SHA. Preserve paid IDs, historical packages, offers and existing ownership. All paid signing and new checkout require explicit fullTextReviewedSha256 matching package digest; existing complete verified package byte checks still apply. Existing paid owners may retrieve legacy selection only as previously purchased material pending corrective full edition; no new charge for partial package. C002 free exempt. Studio catalogue shows paid legacy entries as publication-hold, describes existing recorded status and integrity separately; count actual catalogue records. Keep existing catalogue IDs and app data intact.
**Ollama:** same configured host/key for tags/chat/embed; select discovered non-embedding model, prefer configured or qwen3:8b if available, allow explicit model input; tags label "model discovery" rather than inference ready. Apply explicit bounded per-request timeout (tags 15s, chat/embed 300s), surface operation/host and nested error code without tokens, HTTP status and upstream message, empty reply error; do not add failed assistant responses to model context. UI handles request/network errors and stale work selections; clear loaded source on work change, preserve fetched source digest and URL only until edited. No silent switch to hosted provider or paid calls. Optional legacy Ollama embeddings are separately labelled noncanonical; do not change L.33.1 CPU Qwen 0.6B model/registry/index. Require exact batch count, nonempty finite same-dimensional vectors and reject truncation (truncate:false), no empty vector. UI write means stage, not publish. No unit tests or smoke gates; actual build is release verification. Admin Studio is not end-user bundle; service changes require separate deployment and real host verification, no automatic live deploy of unreviewed books. Release via existing hosted workflow only if complete candidate, with prior disk-capacity failure disclosed.

#### L.35.1 — Explicit excerpt disclosure (operator clarification)
**Metadata:** Robin; 2026-12-23 Toronto; SM-PD-STUDIO-20261223; supplement L.35. A checksum verifies bytes, never completeness. The four known historical paid sample packages are labelled `EXCERPT — PUBLICATION HOLD` at the moment the Studio displays the work, rather than `PUBLISHED-PAID` as if whole. Display completeness separately from byte integrity; every transform/stage result says `Completeness unreviewed; not publishable` until affirmative digest-bound review, and never implies full work from source fetch, paragraph count, or embedding success. Existing free Haydock selection is identified as selection, separate from corpus-backed full reader. Customer catalogue and checkout must not imply excerpt delivery is a complete paid work; preserve prior purchase ownership and source files, with no new charges for excerpt packages.

L.35 provenance refinement: alongside edition.json and review.json, retain exact source UTF-8 bytes as immutable source.txt in the digest-keyed outbox. Recompute source SHA from bytes before write; never substitute normalized browser textarea data for the original fetched source unless operator changed it. UI retains original fetch text plus normalized presentation snapshot, clears source on edit/work switch. Never infer editorial approval. Repeated staging of identical source and vector values is idempotent; do not stamp dynamic timestamps into immutable embedding content.

#### L.35.2 — Absolute full-work rule (operator correction, 2026-12-23)
**Metadata:** Robin; KStore SM-PD-STUDIO-20261223; supersedes any L.35 language permitting existing owners to retrieve a legacy excerpt. Never offer, publish, sign, sell, deliver or present an excerpt as a book, even if disclosed, free, already purchased or temporarily available. Historical excerpts survive only as preserved internal records, not customer-facing products or fallback. The only internal incomplete data permissible under L.33 is an acquisition record/source fragment explicitly not a product. The studio can retain internal unreviewed staging but cannot claim it as a book ready for any customer. Every paid manifest and content route, checkout readiness and signing must require exact digest-bound full-work review plus existing integrity; wrong/missing review fails closed. Do not delete existing records or revoke prior ownership; reconcile actual paid-but-undelivered transactions and deliver a complete approved edition without a new charge or refund per standing controlled refund policy. C002 full corpus-backed free reader is unchanged; its separately stored excerpts must never be offered as a whole-book download. No excerpt product even with a conspicuous label; excerpt disclosure is solely an internal admin audit label. No fabricated approval or automatically charged replacement.

#### L.35.3 — Client-side complete-work proof and offline preservation
**Metadata:** Robin; 2026-12-23 Toronto; SM-PD-STUDIO-20261223; canonical master; Admin-Manual rule+incident commits 07074fd25c3d275ce09d100c72cb15948d78da8e and 6118acab909ee95988c49cffce4e965dbda9e61a. Explicit operator-directed excerpt exception only (none now). Prior customer metadata and cached byte integrity are insufficient for opening a book. Remote signing payload carries `fullTextReviewedSha256` matching `sha256` after affirmative editorial review; signing CLI includes the operator-supplied reviewed hash and service manifests include same. Client validates signature, equality and actual downloaded hash. Preserve proof in InstalledEditionRecord; previously cached samples lack proof and are not customer-readable; preserve bytes and user ownership, progress and annotations. Archive existing cache record under `archive:<editionId>:<oldDigest>` before replacing with approved new full edition, no destructive cleanup. In src/core/library/types.ts, download.ts, catalogue.ts, viewState.ts, src/core/entitlements/api.ts and index.ts, use one proof predicate requiring fullTextReviewedSha256 equals sha256 and source delivered through authenticated signed manifest; descriptor availability requires remote fullTextAvailable true AND matching review digest; unavailable bundled descriptors fail closed, C002 corpus-backed free reader bypass unchanged. Checkout independently requires proof, existing provider readiness and pinning; restore retains pending ownership without reading until supported. In src/ui/library/BookstoreView.tsx, LibraryView.tsx, LibraryReader.tsx, count only actual complete ready/verified-installed books, not historical placeholders, do not list unavailable items as purchasable or enable open/download; owned but undelivered record remains truthful, no new charge, preserved entitlement, no excerpt fallback or direct link access. App may continue offline reading approved cached editions with signed proof; legacy extracts never readable as books. C002 reads exact underlying full corpus only, never legacy sample package. Studio only offers legitimate English structured transformation until distinct original-language schema explicitly authorized. No fabricated bilingual setting. Reuse layout, no wider change.
### L.36 — Recover hosted Android package runner disk capacity (SM-RELEASE-DISK-20261223)
**Metadata:** Robin; 2026-12-23 Toronto; canonical master; KStore SM-RELEASE-DISK-20261223; evidence run 51197379309 Android job 158147804024 all other lanes passed, only 6,237,990,912 free bytes before universal APK/AAB build then Worker log write failed ENOSPC. Preserve release controller, four exact native ABI lanes, production keystore, signed APK first then AAB, actual 16KB/signature/ABI/digest checks, existing release publishing and all prior artifacts. In .github/workflows/hosted-native.yml final android job, before prebuilt downloads, reclaim ONLY unused disposable GitHub-hosted image components (not project code, source, user files, artifacts, required SDK/NDK/build-tools or credentials). Enumerate actual installed SDK components using sdkmanager --list_installed; uninstall unused NDK versions, system images and emulator (no emulator tests under L.34), retaining exact pinned NDK 27.0.12077973, platform android-36, build-tools; no unrestricted deletion. Remove unused preloaded Docker images using docker image prune only on this fresh hosted runner; if available uninstall unused preinstalled OS packages via package manager, conservative allowlist. Report actual df before/after and before Gradle packaging; keep all artifact directories immutable. Use build cache layout to avoid duplication if needed (verified hard links only for identical immutable native files where build tool won't mutate). Never weaken release checks or claim success without artifacts. Dispatch new canonical release workflow after implementation, not rerun prior failed stamp; let automatic build script allocate version. Existing disk evidence is not proof of resolution. No unit/smoke or emulator gate. No EnZIME changes while other agent works on it.

### L.37 — Restore the already-approved bilingual Mass rubric and Gloria contracts (SM-RUBRIC-GLORIA-20261223)
**Metadata:** owner/operator Robin; incident 2026-12-23 Toronto; canonical repository rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05, master; source reservation observed v3.21.66914/versionCode 3000021 (not proof of Play publication); evidence operator's clean uninstall/reinstall of latest Play release, three screenshots dated 2026-12-23 showing two visible “! Gloria” rows after the Kyrie, enabled rubric layer with near-absent directions, Latin-only “Qua finita, junctis manibus, et alternatim cum Ministris, dicit:” incorrectly paired with English “P. Lord, have mercy.” KStore SM-RUBRIC-GLORIA-20261223; architect → checklist → independent coder → real corpus/product verification; status REOPENED, not acceptance. Corrective reconciliation of binding §12 BR-1 and LR approved 2026-12-17, not a new feature or change of agreed architecture.
**Invariant:** The selected Mass's DO-sourced rubrics are complete at DO-provided granularity for the selected Mass form; the actual English translation is available immediately beside/beneath the Latin (English-only mode displays the English rubric). A rubric is a direction, not spoken prayer, scripture citation, internal control or section marker. Never attach an English prayer to a Latin direction or consume any prayer as the counterpart of a missing direction. Preserve each language's order, exact full text, and independent source line anchors for selection, annotation, navigation, echo, TTS and exports. Reconcile parallel raw corpus lines BEFORE applying specials or projecting interleaved rows: identify controls, exact structural labels, directions, references, spoken lines, separator/empty lines; synchronize actual English/Latin control boundaries, retaining unmatched material rather than indexing one language's skip flags into the other. Use actual corpus section evidence; if source counterpart absent, supply an accurate, checked translation for each missing direction from that source (not generic invented ceremony, not a partial/excerpted corpus, not a runtime inference/download). Apply independent language-side conditions when represented on both sides; when an asymmetric source directive governs a shared passage, align the affected passage faithfully before filtering. Preserve the existing DO low/solemn/Requiem/selected-day conditions. Source raw markers are not UI copy. Identical scripture citations may deduplicate; translated rubrics never deduplicate merely by markup. Existing §12 invariant and §7.5 role rubric granularity still govern. Keep source-derived instructions, not new manual choreography.
**Gloria:** classify one or more leading source bangs plus exact standalone Gloria (case/whitespace-insensitive) as a structural heading/control, never a visible red rubric. Normalize that marker at its logical Kyrie/Gloria location; when omitted show exactly one existing LiturgicalExplanationControl with readable English title “Gloria omitted” and actual selected-day reason, independent of rubric visibility; hovering/focus reveals reason, tapping/clicking opens existing full explanatory modal with close and outside-tap/Escape. Share selected Mass predicate/context between reader, text specials and map; do not derive omission from absence of text or a raw marker. When prescribed, preserve the entire Gloria hymn and do not display an omission control, including feasts during Advent and relevant exceptional formularies. Never suppress Gloria Patri or directions containing Gloria. No raw control/duplicated heading visible in either language or layout.
**Presentation:** existing mass.rubrics sidecar toggle applies immediately to all actual Mass instructions in the reader, including Ordinary and propers, narrow/interleaved, split and English-only where applicable; on shows full direction text, off hides only directions (without empty orphan rows), never spoken prayers/citations/teaching/gloria control. Reuse .rubric-text and accessibility/language attributes; no UI redesign, no duplicate toggles. Exact Kyrie direction English: “When this is finished, with hands joined, the priest says alternately with the servers:” (or the source's equivalent); the first Kyrie prayer must remain present and its English “Lord, have mercy” paired with it. Actual DB/source must be inspected: quantify directions and missing translations by section, distinguish source deficiency from renderer loss, verify all available English directions preserved. Verify actual 2026-12-23 Advent ferial, Christmas prescribed Gloria, and differing Mass forms on the app/actual corpus; no unit tests, no synthetic substitute claimed as device verification. Build pipeline and reserved version untouched by this correction; canonical automated stamper owns next candidate. No Play track edits or unrelated work.

**L.37 extension — operator direction 2026-12-23 (rubric metadata affordance, no fabricated ceremony):** Model each source-addressed rubric direction as structured metadata, separated from the underlying spoken text. Its stable anchor identifies source path, section and line (or span); language text remains linked, not duplicated per role. Role associations are optional/many-to-many; current DO role granularity is preserved and absence of an association is unknown/general, not a restriction. Design registry identifiers to accommodate future `acolyte`, `master-of-ceremonies`, `thurifer`, `crucifer`, `candle-bearer` (lucifer) and additional roles; future associations may include Mass-form applicability, sequence, gesture/action, position/objects, references and source/provenance without changing the underlying Mass text or losing the source anchors. Existing role lens must not hide other prayers/directions; do not introduce empty UI role options, fabricated rubrics or future-content claims. Add only inexpensive typed extension affordance at the actual rubric data/adapter boundary now; no new DB migration or loading of external ceremonial manuals in this repair. Separate future authored role datasets from this DO repair.

**Role registry clarification (operator 2026-12-23):** retain the existing celebrant/priest, deacon, subdeacon and servers identities and accommodate music director alongside future ceremonial roles above. Existing source role metadata can be distinguished from future authorized musical data: the operator has a Liber Usualis (approximately 200 MB) for eventual separate ingestion/chant linkage; no copy is available to this repair and no ingestion, assumed edition or musical direction is authorized by this clarification. Source-addressed role data can link to separately versioned musical/ceremonial materials without modifying prayer text.

**Training affordance clarification (operator 2026-12-23):** roles are for instruction in how to serve the rite, not merely text highlighting. A future role instruction binds an authorized source citation to the exact Mass station, source section/line/span and cue/event; ordered phase before/during/after, action/response (what to do/say), actor(s), Mass form/conditional applicability, position/orientation, needed implement or book, and relation to preceding/following cues. Multiple actors can perform linked actions at one station; role-specific training traversal follows the same chronological Mass anchors and can later teach/practice each actor's part without modifying the missal's prayer or exposing unsupported choreography. Provide optional metadata/cue structures only in this repair, keeping no-data roles unpopulated until documented authoritative materials (including the operator's Liber Usualis for musical roles) are separately ingested; no invented lessons, no new training UI solely for empty affordances.

**Delivery is part of the instruction (operator 2026-12-23):** the training metadata may encode source-attested delivery (sotto voce, aloud, chanted/sung, silent/no utterance, or unspecified/unknown), actor, conditional form and cue; never infer loudness merely from an italic style or role. Preserve the literal source rubric and its English direction even when the delivery metadata is not yet structured. This is descriptive training, not automatic change to TTS or liturgical spoken text.

**Separate official rubric from coaching (operator 2026-12-23):** future Wafer Whisper training may attach practical coaching notes to the same exact ritual cue (e.g. rising from a genuflection without leaning on a portable altar), with an explicit `rubric` versus `coaching-note` provenance/category; notes are attributed authored advice, not presented as prescribed ceremony. Preserve source directions exactly and do not publish empty or unreviewed training content in this repair.

**Current titular rank badge correction (operator 2026-12-23):** the raw source's legacy Semiduplex, Duplex (including Duplex majus/mixtures), Simplex labels are historical classifications, not operative rank chips in the selected 1960/1962 Mass header. At the App.tsx header presentation boundary suppress the raw badge whenever its rankClass includes those legacy rank terms (case-insensitive whole word); preserve all stored labels, corpus, numeric rank, winner/commemoration logic and source/history views. Do not infer a replacement I–IV rank from legacy strings or numeric rank, or delete historical material; retain other existing badges unchanged. Future training source metadata can include rubric regime/edition applicability. No redesign.

### L.38 — Correct certificate evidence extraction without changing the sole signer (SM-SIGNER-READ-20261223)
**Metadata:** Robin; 2026-12-23 Toronto; canonical master; KStore SM-SIGNER-READ-20261223; preexisting 3.21.66914/code 3000021 canonical run 51287800225, Android job 158442326423 last packaging step reached AAB validate then terminal “Release incomplete: Cannot read APK/AAB/production signer certificate SHA-256”. No evidence of signature mismatch or another keystore; no changing, creating, rotating, or copying keystore. Existing signer-equality contract remains mandatory. The verifier scripts/release.py verify_android_signer shall obtain production cert from the configured sole existing key alias by keytool exportcert -rfc and convert its single PEM certificate to DER before SHA-256; verify AAB signature as presently and retrieve actual signed bundle leaf cert(s) by keytool -printcert -rfc -jarfile with deterministic English locale; parse actual signer section(s) and certificate PEM through ssl.PEM_cert_to_DER_cert, select the first/leaf certificate for each signer, require exactly one signing identity and SHA-256 equality to configured alias. APK must first pass existing apksigner verify; robustly parse actual print-certs certificate SHA-256 digest label with optional colon separators, lower/upper case, require exactly 32 digest bytes and exactly one signer, no lineage/cert-chain digest confusion. Retain signer equality and all APK/AAB verification checks (16K, manifest, identity, ABIs, actual native payload and symbols). Diagnostics identify which of keystore, AAB, APK certificate extraction failed without dumping password, credential, full environment or credentials or claiming a mismatch; when extraction succeeds but digests differ fail closed distinctly. No replacement credential, no broad parser matching arbitrary digests, no bypass. Preserve old artifacts, current stamp and existing build lane policy; next canonical workflow reserves fresh source after fix and code freeze. Actual keytool tooling validation/read of existing artifacts where available only, no synthetic keystore creation, no test build unless operator-directed. Source verification not proof of release.

## L.39 — Edition completion: source-specific rights evidence, no premature blocker
**Metadata:** operator Robin Cheung; 2026-12-23 Toronto; target master; source version 3.23.67608; scope PD work studio/acquisition register, no EnZIME changes. Related L.35–36 and T68.
For each catalogue identity retain exact historical edition/translation, source URL and source digest, clickable source-specific rights evidence and licence-policy URL, captured provenance/rights statement and source archive locator. Distinguish source assertion (e.g. US public domain) from independently reviewed territorial distribution eligibility. Do not infer worldwide approval or use a bare Boolean, missing URL, generic review label or unattempted workflow step as a blocker. Continue private full-work acquisition, exact text verification, ingestion and package preparation in parallel with rights evidence collection. No sale or public promotion without applicable proof and publication gate; no excerpt substitution except explicit operator direction. A terminal dependency is reportable only after available permitted alternatives and downstream parallel work are exhausted, with attempts, evidence and concrete dependency recorded per title. Preserve existing source bytes, ownership, shared model registry and CPU embedding architecture.



### L.40 — Recover six historical copies; build once (SM-KEY-RECOVERY-6-20261223)
**Metadata:** Robin; 2026-12-23 Toronto; master; urgent; Admin-Manual CC11 and DOCS/ADMIN-MANUAL-COMPILATION.md; KStore SM-KEY-RECOVERY-6-20261223. Operator clarification supersedes preceding six-build interpretation: **six recovery samples, one actual Android build.** 
Recover three historical QR backups and three randomly selected distinct historical ASCII-armour commits of the sole canonical Android production key in `CREDENTIALS/PlayStore/`. Use the actual historical data, reconstruct the six separately, compare their recovered bytes with the canonical key, and record which match (no rerolling failures). Select one successfully recovered copy and perform exactly one ordinary signed Android build with it. Report QR and armour recovery count /3 each, combined count /6 and percentages once measured, together with the actual result of the single build. Do not confuse a build or verifier failure with a recovery mismatch. Keep the credential material in authorized private storage and out of logs/artifacts, preserve the canonical key and prior work. No new keys or six builds. No extra acceptance criteria beyond the ordinary build recipe. 

### L.41 — PD Work Studio accepts every acquired complete plain-text source (SM-PD-STUDIO-FULLTEXT-20261224)
**Metadata:** operator Robin; 2026-12-24 Toronto; target master; baseline 6bc2c7b; scope `tools/pd-ingestor/lib.mjs` only (`assertPlainText`, `stripPublicDomainBoilerplate`, `transformTextToEdition`); supplements L.35, changes no route, staging layout, review status, publication gate, catalogue, service or customer app. Status: PROPOSED, awaiting operator signoff under the amendment-sequence gate; no checklist row and no code exist for it.
**Observed (measured 2026-12-24 at baseline, studio run against a scratch copy of the repository):** the studio starts, serves 68 catalogue works, and fetches Gutenberg 1653 as full plain text. All 275 acquired `.txt`/`.md` sources under `services/bookstore/acquisition/inbox` (59 works, 9,441,314 words) were submitted to `/api/ingest`. 253 stage with every source word present in source order, no block over 1,500 characters, byte-identical `source.txt`, and idempotent retry. 22 complete sources across 10 works are refused by `assertPlainText` although they are plain text: 20 because OCR noise such as `<hese Persons older…` followed anywhere later by `>` matches the tag pattern (C021 ×2, C022 ×2, C042, C049, C056, C058, C059, C061 ×11), and 2 because Project Gutenberg page breaks use U+000C form feed (C023 `27435-0.txt`, C030 `34022-0.txt`). In 47 staged sources a Markdown heading line longer than 120 characters stays in the prose with its literal `#` marker. Ollama chat and the legacy Ollama embeddings were not exercised: no Ollama endpoint was reachable from the measuring host.
**Form feed:** U+000C is plain-text page-break whitespace, not binary data. `assertPlainText` accepts it; every other character in the existing rejected control set (U+0000–U+0008, U+000B, U+000E–U+001F, U+007F, U+FFFD) is still refused. During transformation each U+000C is a paragraph break. The staged `source.txt` and its SHA-256 keep the exact original bytes, form feeds included.
**Markup detection:** a source is refused as markup only when it contains at least one of: (1) `<!DOCTYPE`, `<?xml` or `<!--`; (2) a closing tag `</name>` (optional whitespace before `>`) whose name is in the closed set `html, head, body, title, script, style, div, span, p, a, table, thead, tbody, tr, td, th, ul, ol, li, h1, h2, h3, h4, h5, h6, b, i, em, strong, u, sup, sub, blockquote, pre, code, font, center`; (3) an opening tag wholly on one line, `<name>`, `<name/>` or `<name` + whitespace + attributes + `>`, whose name is in the closed set `html, head, body, meta, link, script, style, div, span, table, br, hr, img`. Matching is case-insensitive. A `<` followed by other text is OCR noise and is preserved as text. The refusal message is unchanged. Measured with this rule on the same inbox: 275 of 275 plain sources accepted, 23 of 23 `.html` files refused.
**Over-length Markdown heading lines:** a line that begins with one to three `#` and whitespace but exceeds the 120-character heading limit remains prose at its position; the leading `#` marker and following whitespace are removed from the block text. No word is added, dropped or reordered.
**Unchanged:** 12 MB single-source limit, UTF-8 fatal decoding, Gutenberg marker requirements, heading set, 1,500-character blocks, English-only structured transformation (L.35.3), immutable digest-keyed outbox, `Completeness unreviewed; not publishable`, and the absolute full-work rule (L.35.2). Works that are Latin or larger than one 12 MB text (C062, C066, C067, C068 and the Latin parts of C063–C065) remain outside what the studio can transform; an original-language and multi-volume edition schema is a separate operator decision and is not architected here.
**Verification:** rerun the same measurement — every plain-text inbox source staged into a scratch copy, exact ordered word comparison against the source after boilerplate removal, block-length, source-byte and retry checks — and report the actual counts. No unit or smoke gate is added (L.35).

### L.42 — PD Work Studio shows every work's ingestion state in every form; Latin and dataset-scale works stay on the per-work pipeline (SM-PD-STUDIO-ALLFORMS-20261224)
**Metadata:** operator Robin; 2026-12-24 Toronto; target master; baseline 6bc2c7b; scope `tools/pd-ingestor/lib.mjs`, `tools/pd-ingestor/lib.d.mts`, `tools/pd-ingestor/server.mjs`, `tools/pd-ingestor/index.html`, `tools/pd-ingestor/README.md`; read-only over `services/bookstore/acquisition/triple-source-register.json`, `services/bookstore/acquisition/processed/<catalogueId>/snapshots/<sha256>/manifest.json` and `services/bookstore/acquisition/triple-ingest-receipt.json`; supplements L.33, L.33.1, L.35 and L.39; independent of L.41. Changes no ingestion script, package, embedding, catalogue, service or customer app. Status: PROPOSED, awaiting operator signoff under the amendment-sequence gate; no checklist row and no code exist for it.
**Observed (2026-12-24 at baseline):** two ingestion paths exist. The Studio transforms one English plain-text source of at most 12 MB into an `EditionContent` v1 staging package (L.35). The per-work pipeline `scripts/library/triple_ingest.py` (L.33, L.33.1) builds, for each catalogue ID, a SQLite package with exact source bytes, ordered reader blocks carrying separate `latin` and `english` text, full-text index, graph, and 512-dimensional CPU Qwen vectors; it already carries Latin (C062 is ingested from the corpus as Latin). The Studio shows none of that state: its catalogue reads only `catalogue.seed.json`, `editions.json` and `catalog.json`, so every work without a published edition shows as `candidate` whatever has actually been acquired, packaged or embedded. The committed records: the register lists 62 works acquired, 4 corpus, 2 missing (C066, C068). 61 snapshot manifests exist for 59 works (C004 and C052 have two each); every snapshot directory name equals its manifest's `sqlite.sha256` and `archive.rawSha256`. Taking the manifest with the greatest `updatedAt` per work: 300,013 reader blocks, 309,142 embedding inputs and 936 embeddings, held entirely by C004 (558 of 558) and C052 (378 of 378); the other 57 works record 0 embeddings. Nine works have no snapshot: C056, C057, C058, C059, C063, C064, C067 (sources acquired) and C066, C068 (no source). The aggregate receipt of 2026-12-23T20:24:58Z is older than the snapshots: it reports 54 packages and 667 embeddings, and its SQLite hash differs from the latest snapshot for all 59 works. An aggregate that can fall behind is therefore not the source of truth.
**Decision — one work, every form, on one screen:** the Studio is the operator's single view of whether each catalogue work exists in each form. It reports recorded facts from the per-work records and never converts them into a claim of completeness (L.35.1).
**`loadIngestionState(repoRoot)`** (new export of `lib.mjs`, declared in `lib.d.mts`): returns `{ registerRead, receipt, totals, byCatalogueId }`.
- `registerRead` is `'ok'`, `'missing'` or `'unreadable'`. An absent or unparseable register yields that state and no source rows, never zeros presented as data.
- `byCatalogueId[id]` is `{ source, package, snapshotCount, invalidSnapshots }`.
- `source` comes from the register row, or `null`: `status` verbatim (observed closed set `acquired`, `corpus`, `missing`; any other value is shown verbatim), `sourceCompleteness` verbatim, `rights` verbatim, `fileCount` = length of `sources`, `totalBytes` = sum of numeric `sources[].bytes`.
- `package` comes from the snapshot manifests of that work, or `null` when there is none. A manifest is valid only when it parses, its `catalogueId` equals the directory's work ID, and the snapshot directory name equals both `sqlite.sha256` and `archive.rawSha256`; other manifests are counted in `invalidSnapshots` and never used. Among valid manifests the one with the greatest `updatedAt` string is selected (ISO-8601 UTC strings compare lexically). From it: `updatedAt`, `processing` verbatim (observed closed set `graph-and-reader-ready`, `embedding-partial`, `embedded`; any other value shown verbatim), `sourceStatus`, `counts` verbatim, `sqlite.sha256`, `sqlite.bytes`, `sqlite.quickCheck`, `sqlite.foreignKeyCheck`, `embedding.actualRows`, `embedding.expectedRows`, `embedding.policy`. `snapshotCount` is the number of valid manifests.
- `totals` is computed from the selected manifests only: `packages` (works with a package), `withoutPackage` (catalogue works with none), `textBlocks`, `embeddingInputs`, `embeddings` (sums of the corresponding `counts` fields), `fullyEmbedded` (works where `counts.embeddings` equals `counts.embedding_inputs` and is greater than 0).
- `receipt` is `{ read, updatedAt, staleWorks }`: `read` is `'ok'`, `'missing'` or `'unreadable'`; `staleWorks` is the number of works whose receipt row `sqlite.sha256` differs from the selected manifest's, or which have a package and no receipt `sqlite`. The receipt supplies no count shown as current.
- The function reads manifests only; it does not open, decompress or hash any `book.sqlite.zst`.
**Route:** `GET /api/catalogue` adds `ingestion: loadIngestionState(repoRoot)` beside `works`. No new route, no write, no change to existing fields.
**UI (`index.html`), reusing the existing work list and detail pane:** each work row gains four fixed-order text chips: `Source: <status>` or `Source: not recorded`; `Reader: <text_blocks> blocks` or `Reader: none`; `Graph: <nodes> nodes / <edges> edges` or `Graph: none`; `Vectors: <embeddings>/<embedding_inputs>` or `Vectors: none`. The `none` forms are used when the work has no package. When the register `status` and the manifest `sourceStatus` differ, the row shows `Records disagree: register <a>, package <b>`. The list header shows exactly `Packages <packages> of <catalogue count>; vectors <embeddings>/<embeddingInputs>; fully embedded <fullyEmbedded>`, and, when `receipt.staleWorks` is greater than 0, `Aggregate receipt <updatedAt> is out of date for <staleWorks> works`. The existing stage filter gains one option, `Not in every form`, selecting works where any of the following holds: source status is not `acquired` or `corpus`; there is no package; `counts.text_blocks` is 0; `counts.embedding_inputs` is 0; `counts.embeddings` differs from `counts.embedding_inputs`. The detail pane shows `sourceCompleteness`, `rights`, file count and bytes, snapshot time, snapshot count, invalid snapshot count, SQLite hash and check results, and embedding policy verbatim. No chip, colour or wording says complete, full or verified work; the detail pane carries the fixed line `Recorded counts only. Completeness is established by digest-bound full-text review, not by these numbers.`
**Latin and dataset-scale works:** for catalogue IDs C062, C066, C067 and C068 the detail pane shows the fixed notice `Latin corpus work: ingested by the per-work pipeline (L.33), not by this transform.` and the Fetch, Preview and Stage controls are disabled for those four IDs. The Studio's transform stays English-only (L.35.3) and single-source at 12 MB. No original-language `EditionContent` schema and no multi-volume edition package are created by this section.
**Left open for the operator, not architected here:** the form in which a customer receives a Latin or dataset-scale work (per-work SQLite package from L.33, a corpus-backed reader as L.32.4 does for C002, or a new edition schema). Acquisition and per-work ingestion of those works proceed under L.33 and L.39 without waiting for that decision.
**Verification:** start the Studio against the repository and read `/api/catalogue`; confirm every catalogue work carries a source half and a package half or an explicit `null`; confirm the totals against a direct read of the manifests (at baseline: 59 packages, 9 without, 309,142 embedding inputs, 936 embeddings, 2 fully embedded, receipt out of date for 59 works); confirm C004 shows 558/558 from its later snapshot and not 0/558 from its earlier one. Open the UI and confirm the four chips, the header lines, the filter and the disabled controls on C062, C066, C067, C068. No unit or smoke gate is added (L.35).

### L.43 — Standalone navigation entry reads "About" (SM-ABOUT-NAV-20261224)

**Metadata:** 2026-12-24 (Toronto); project SanctissiMissa v3 Lite; operator Robin; baseline master 6bc2c7bcd7316138b0472c7c4ef6ba19f7dfcb0e; authority: operator correction 2026-12-20 (draft PR #15, never merged, never signed) and operator message 2026-12-24 "yes to pr 15"; status target, not implemented. This section replaces PR #15's unmerged section SM-ABOUT-NAV-20261220; PR #15 is closed unmerged once this lands, because its branch predates L.29–L.40.

**Current behaviour:** `src/App.tsx` defines `UTIL_NAV` with `{ id: 'about', ico: 'ℹ', label: 'Help · About' }`. The desktop rail text, its accessible name and tooltip, and the phone More resources dialog's System group all render that one entry. Neither surface is a Help menu with an About submenu, so the composite label is wrong.

**Target:** the entry is exactly `{ id: 'about', ico: 'ℹ', label: 'About' }`. Route id `about`, icon `ℹ`, guide anchor `nav-about`, `MORE_GROUPS` membership and order, click handling and `AboutView` content are unchanged. No Help menu is created.

**Files (closed set):**
1. `src/App.tsx` — the one `label` string in `UTIL_NAV`.
2. `tests/workspaceNavigation.test.ts` — the existing assertion on `aboutEntry.label` becomes `assert.equal(aboutEntry.label, 'About', 'About label must be exactly "About"');`. No test is added or removed.

Earlier occurrences of the literal `Help · About` in `CHECKLIST.md` and in older architecture text are history and stay as written.

**Acceptance:** `npm test` passes for `tests/workspaceNavigation.test.ts`. In the running app the desktop rail shows `About` (text, accessible name and tooltip) and opens the About view; on a phone-width viewport More resources → System → `About` opens the same view. No other label changes.


### L.44 — Ordinary Form / 1962 comparison as hover callouts and context-menu entries (SM-REF-COMPARE-20261224)

**Metadata:** 2026-12-24 (Toronto); project SanctissiMissa v3 Lite; operator Robin; baseline master 6bc2c7bcd7316138b0472c7c4ef6ba19f7dfcb0e; authority: operator messages 2026-12-24 "yes to pr 15 and 8 changes", "Mass reference: not inline beside the text only callouts on hover (desktop) and added to the long-press context/right-click", and "i mean the OF/EF comparison. the actual mass reference has of course its own left menu icon"; status target, not implemented. Scope: the Mass Reference article view, the shared reader's context menu, the station context menus of the Mass strip and the full map, and one application-owned comparison dialog. Out of scope and unchanged: the Mass Reference entry and icon in the left navigation (`{ id: 'reference', ico: '🏛', label: 'Mass Reference' }` in `NAV`), the Reference rail of L.29.2, the 37 article texts, the Missal reader's text, the day/rank masthead, Office, Scripture, Bookstore, payments, version and build scripts.

**L.44.0 — What becomes of draft PR #8 (§K.5U, SM-REF-20261220, never merged, never signed).**
- U.1 (a distinct Reference rail) was delivered under L.29.2 and is not changed here.
- U.2 (selecting an article brings it into view) was not built; it is carried forward as L.44.6.
- U.3's always-present comparison section and always-present official link are carried forward in L.44.1. U.3's inline "OF comparison" bookmark buttons and paragraph highlight inside the text are rejected by the operator and are not built: nothing is drawn in or beside the article text at rest.
- U.3's authored paragraph map is kept as data (L.44.1) and now decides only where a hover callout may appear.
- The "adjacent future work" note of PR #8 stays unauthorized.
PR #8 is closed unmerged once this section is signed.

**L.44.1 — Data (`src/core/reference/massReference.ts`).** `content/chant/reference.json` is not edited: `body`, `summary`, `sources`, `ordinaryFormNote` and `ordinaryFormLink` of all 37 articles stay byte-for-byte. The comparison shown anywhere in this section is always the article's own `ordinaryFormNote` (the Ordinary Form side), the article's own `summary` (the 1962 side) and its `ordinaryFormLink`. No text is generated at run time and no new liturgical claim is authored.

`articleToReaderSections(article: MassReferenceArticle): ReaderSection[]` loses its boolean parameter and always returns two sections, in this order, with the existing anchors, node keys, titles, meta strings and classes: the body section (`anchor` `<id>`, `nodeKey` `ref:<id>`) and the comparison section (`anchor` `<id>-of`, `nodeKey` `ref:<id>/ordinary-form`, title `1962 vs. Ordinary Form Comparison`). This always-present section is the keyboard, screen-reader and touch-readable baseline.

New export `REFERENCE_COMPARISON_PARAGRAPHS: Readonly<Record<string, readonly number[]>>`, zero-based indexes into `article.body`, exactly:

| Article id | Paragraphs | Article id | Paragraphs |
|---|---|---|---|
| intro-missal-1962 | 1, 2 | station-graduale-p | 0 |
| intro-liturgical-year | 0, 1, 2 | station-evangelium | 1, 2 |
| intro-sanctuary-vestments | 0, 1, 2 | station-credo | 0, 1 |
| intro-ministers-vessels | 0 | station-offertorium | 0, 2 |
| intro-postures-gestures | 0, 2 | station-lavabo | 0 |
| intro-forms-of-mass | 0, 1 | station-orate-fratres | 0, 2 |
| station-asperges | 0 | station-secreta | 0, 1 |
| station-iudica | 0 | station-praefatio | 1 |
| station-confiteor | 0, 1 | station-sanctus | 0, 1 |
| station-introitus | 0, 1 | station-canon | 0, 2 |
| station-kyrie | 0 | station-pater-noster | 0, 1 |
| station-gloria | 1 | station-agnus-dei | 1, 2 |
| station-oratio | 0, 2 | station-communio | 0 |
| station-lectio-l1 | 0 | station-postcommunio | 0 |
| station-graduale-l1 | 0, 1 | station-super-populum | 0 |
| station-oratio-l1 | 0 | station-ite | 0, 2 |
| station-lectio | 0, 2 | station-ultimum-evangelium | 0 |
| station-graduale | 0 | | |
| station-alleluia | 0 | | |
| station-tractus | 0 | | |

New export `referenceComparisonLines(article: MassReferenceArticle): number[]` converts those paragraph indexes to the reader's `data-line` indexes of the body section. Because the body is rendered as `article.body.join('\n\n')`, the line index of paragraph `p` is the sum, over every earlier paragraph `q`, of (number of `\n`-separated lines in `body[q]`) + 1. It returns an ascending list without duplicates and `[]` for an article id absent from the map.

`validateMassReferenceCorpus` gains three errors: an article with no entry or an empty entry in the map (`Article <id> has no comparison paragraph`); an index that is not an integer in `0 … body.length − 1` (`Article <id> comparison paragraph <n> is out of range`); an empty or whitespace-only `ordinaryFormNote` (`Article <id> has no Ordinary Form note`).

**L.44.2 — The comparison dialog (`src/ui/OrdinaryFormComparisonDialog.tsx`, new; owned by `src/App.tsx`).** One dialog serves every entry point so the reader sees the same comparison wherever it is asked for.

`App` adds state `comparisonArticleId: string | null` (initially `null`) and `openComparison(id: string)`, which does nothing unless `articleById(id)` exists and otherwise sets the state. `App` sets the state back to `null` when `view` or `date` changes.

Props: `article: MassReferenceArticle | null`; `showOpenArticle: boolean`; `onOpenArticle: (id: string) => void`; `onClose: () => void`. `App` passes `article = articleById(comparisonArticleId)`, `showOpenArticle = view !== 'reference' || referenceArticleId !== comparisonArticleId`, `onOpenArticle = id => { setComparisonArticleId(null); selectReferenceArticle(id); setView('reference'); }` (see L.44.6) and `onClose = () => setComparisonArticleId(null)`.

Rendering: a native `<dialog className="of-compare-dialog">`, opened with `showModal()` when `article` becomes non-null and closed with `close()` when it becomes `null`; nothing is rendered inside while `article` is `null`. Contents, top to bottom:
1. a close button, text `×`, `aria-label` `Close comparison`, top right;
2. eyebrow text `Mass Reference`;
3. heading (`h2`) `Ordinary Form comparison`;
4. the article `title` (`h3`) with `latinTitle` beneath it;
5. label `1962 Missal` followed by the article `summary`;
6. label `Ordinary Form` followed by the article `ordinaryFormNote`;
7. link `Official Ordinary Form reference (GIRM / Vatican / USCCB) ↗` to `ordinaryFormLink`, `target="_blank"`, `rel="noopener noreferrer"`;
8. only when `showOpenArticle`: button `Open article in Mass Reference`, which calls `onOpenArticle(article.id)`.

Dismissal: the close button, Escape (`onCancel`), and a pointer press and release that both fall outside the dialog's bounding rectangle (the L.29 backdrop rule) call `onClose`; presses inside, including on the link, never dismiss. On open, the element that had focus is remembered; on close, focus returns to it if it is still in the document. Width `min(34rem, calc(100% - 32px))`, dimmed backdrop, readable in the light, dark and Clockwork Sanctum themes. Styles live in `src/ui/library/library.css` under `.of-compare-dialog`.

**L.44.3 — Hover callout in the article (desktop only; `src/ui/MassReferenceView.tsx`).** Nothing marks the text at rest. When a mouse pointer rests on a mapped paragraph of the open article, a callout shows that article's Ordinary Form note.

- `MassReferenceView` wraps its `SectionReader` in `<div className="reference-compare-host">` and listens there; `SectionReader` and `BilingualText` are not modified for the hover.
- A callout may appear only when all hold: the hover switch of L.44.5 is on; `matchMedia('(hover: hover)')` matches; the event's `pointerType` is `mouse`; no mouse button is down; the pointer is over a `span[data-line]` inside `section[data-nodekey="ref:<active article id>"]`; that span's line index is in `referenceComparisonLines(activeArticle)`; the document has no non-collapsed text selection.
- Dwell: the pointer must stay on the same line span for 400 ms. Moving to another span restarts the wait.
- The callout is rendered through a portal into `document.body` as `<div className="reference-of-callout" role="tooltip">`, `position: fixed`, `pointer-events: none`, width `min(22rem, calc(100vw - 16px))`, placed with the existing `placeFloatingCallout(anchor, box, viewport)` of `src/core/ui/calloutPlacement.ts` using the line span's bounding rectangle as anchor and that function's default gap and side. Contents: heading `Ordinary Form comparison`; the article's `ordinaryFormNote`; a final small line `Right-click for the full comparison and official source`.
- It is removed at once when the pointer leaves that line span or the host, on any `pointerdown`, on `contextmenu`, on scroll (captured on `window`), on window resize, on Escape, when the active article changes, when the switch is turned off, and when the comparison dialog opens. After a `pointerdown` or `contextmenu` it does not reappear until the pointer has entered a different line span or left and re-entered the host.
- Where the shared reader's own word flyout is showing for the same pointer position, the word flyout is left untouched and both may be visible; the comparison callout never captures pointer events, so it cannot block selection, the word flyout or the context menu.
- It never appears for touch or pen input and never on a device without hover. Those readers use L.44.4 and the always-present section of L.44.1.
- Styles live in `src/ui/library/library.css` under `.reference-of-callout`, using the Reference teal accent of L.29.2 for its border and the current theme's surface and ink.

**L.44.4 — Context-menu entries (right-click, long-press, keyboard menu key).** The entry's text is exactly `Compare with Ordinary Form` everywhere, and it always calls `openComparison(<article id>)`.

*(a) Article text.* `SectionReader` gains one optional prop and one exported type:
`export interface ReaderContextAction { label: string; run: () => void }` and `contextActions?: (target: { nodeKey: string | null; line: number | null }) => ReaderContextAction[]`.
When the existing `.ctx-menu` is open and the prop returns a non-empty list for the menu's `nodeKey` and `line`, each action is rendered as a `<button>` in its own group directly beneath the quoted-selection line and above every existing entry; pressing one calls `run()` and then closes the menu. With the prop absent or returning `[]`, the menu's markup is unchanged. The conditions under which the menu opens (right-click on a word or a selection, mouse selection release, touch long-press through the platform `contextmenu`) are unchanged. `MassReferenceView` passes a function that returns `[{ label: 'Compare with Ordinary Form', run: () => onCompare(activeArticle.id) }]` when `nodeKey` is `ref:<active id>` or `ref:<active id>/ordinary-form`, and `[]` otherwise. `MassReferenceView` gains the prop `onCompare: (articleId: string) => void`, which `App` sets to `openComparison`. No other reader surface (Missal, Office, Scripture, Library) passes `contextActions`.

*(b) Stations.* `MapStrip`, `SubwayMap`, `MapStationButton` and `LiturgicalExplanationControl` each gain the prop `onCompare: (articleId: string) => void`, threaded from `App` (`openComparison`) exactly as `onReference` is threaded today. In `MapStationButton`, immediately after the existing `Mass Reference` action is pushed, push `{ label: 'Compare with Ordinary Form', run: () => onCompare(article.id) }` under the same condition (`article` exists). In `LiturgicalExplanationControl`, the callers that pass `onReference` for a station also pass `onCompare` bound to the same article id, and the action is pushed immediately after `Mass Reference` whenever both are present. The existing menu (`useMapInteraction`: right-click, 500 ms touch long-press, ContextMenu key and Shift+F10, arrow keys, Escape, focus return) is otherwise unchanged, and applies in the Missal rail, the Reference rail and the full map. Resulting closed orders: station — `Read the Mass` (when it applies), `Mass Reference`, `Compare with Ordinary Form`; explanation control — `Read explanation`, `Read the Mass` (when it applies), `Mass Reference`, `Compare with Ordinary Form`.

Station hover flyouts are not changed: hovering a station still teaches the station, not the comparison.

**L.44.5 — The switch and the fixed parts of the article view (`src/ui/MassReferenceView.tsx`).**
- The checkbox labelled `Compare with Ordinary Form` is replaced by a checkbox labelled `Ordinary Form callouts on hover`, state `hoverComparison`, initially checked, held in component state (not persisted). It controls only L.44.3. It is hidden with `@media (hover: none)`.
- The comparison section and the link `Official Ordinary Form reference (GIRM / Vatican / USCCB) ↗` in the sources card are always rendered; neither depends on the switch.
- In the hero sentence, the words `and optional Ordinary Form comparison.` become `and an Ordinary Form comparison for every article.` The rest of the sentence is unchanged.

**L.44.6 — Selecting an article brings it into view (PR #8 U.2).** On a narrow screen the article list stacks above the article, so a tap must scroll.
- `App` adds `referenceNonce: number` (initially `0`) and `selectReferenceArticle(id: string)`: if `articleById(id)` is `null` it returns without change; otherwise it sets `referenceArticleId` to `id` and increments `referenceNonce`, also when `id` is already selected. Every place that sets `referenceArticleId` today calls it instead: the share-link branch (with its existing fallback to `intro-missal-1962`), both `onReference` handlers, and `MassReferenceView`'s `onSelectArticle`. It never changes the Missal's `activeStation` or the date.
- `MassReferenceView` gains the prop `selectionNonce: number`. In a layout effect keyed on it, when it is non-zero: request one animation frame; in it, scroll the view's own scroll container (the element carrying `content mass-ref-surface`) so that the top of `#reference-article` sits 12 px below the container's top, computed from the two bounding rectangles and the container's `scrollTop`; use smooth behaviour unless `prefers-reduced-motion: reduce` matches; then focus the article heading (`h3`, given `tabIndex={-1}`) with `preventScroll`. A pending frame is cancelled on cleanup, so a newer selection supersedes an older one. No scroll happens on first mount (nonce `0`), on typing in the search box, or on toggling the switch. Horizontal position and the page outside the container are never scrolled. The search text is kept.

**L.44.7 — Strings (closed set, exact).** `Compare with Ordinary Form`; `Ordinary Form comparison`; `Ordinary Form callouts on hover`; `Right-click for the full comparison and official source`; `Mass Reference`; `1962 Missal`; `Ordinary Form`; `Official Ordinary Form reference (GIRM / Vatican / USCCB) ↗`; `Open article in Mass Reference`; `Close comparison`; `×`; `1962 vs. Ordinary Form Comparison` (existing).

**L.44.8 — Files (closed set).** `src/core/reference/massReference.ts`; `src/ui/OrdinaryFormComparisonDialog.tsx` (new); `src/ui/MassReferenceView.tsx`; `src/ui/SectionReader.tsx` (the `contextActions` prop and its rendering only); `src/ui/MapStationButton.tsx`; `src/ui/LiturgicalExplanation.tsx`; `src/ui/MapStrip.tsx`; `src/ui/SubwayMap.tsx`; `src/App.tsx`; `src/ui/library/library.css`; `tests/massReference.test.ts`. `src/ui/BilingualText.tsx` and `content/chant/reference.json` are not touched. `SectionReader.tsx` is being changed by the folder consolidation; this work starts from master after that change has landed.

In `tests/massReference.test.ts` the existing block that calls `articleToReaderSections(canon, false)` and `(canon, true)` is replaced by one call `articleToReaderSections(canon)` asserting: length `2`; `[0].latin === null`; `[0].english` includes `Roman Canon`; `[1].nodeKey === 'ref:station-canon/ordinary-form'`. Added to the same file: `validateMassReferenceCorpus().ok` is `true`; `Object.keys(REFERENCE_COMPARISON_PARAGRAPHS).length === 37`; `referenceComparisonLines(articleById('station-canon'))` deep-equals `[0, 4]`.

**L.44.9 — Acceptance (rendered, in the running app, at 1280 px desktop with a mouse and at a 360 px touch viewport, in the light, dark and Clockwork Sanctum themes).**
1. The left navigation still shows the 🏛 `Mass Reference` entry and opens the guide; the Reference rail behaves as before.
2. With no interaction, no marker, button or highlight appears in or beside any article's text.
3. Desktop: resting the mouse on a mapped paragraph of `station-gloria` (second paragraph) shows the callout with that article's note after a short pause; the first and third paragraphs show none; moving away, scrolling, pressing a button or pressing Escape removes it; unchecking `Ordinary Form callouts on hover` stops it; it never blocks text selection or the reader's menu.
4. Desktop: right-click on a word in the article body or in the comparison section shows `Compare with Ordinary Form` at the top of the reader menu with the existing entries beneath; choosing it opens the dialog with the 1962 summary, the Ordinary Form note and the official link; ×, Escape and a click outside close it and focus returns.
5. Touch: no callout ever appears; long-press on article text shows the same entry; long-press on a station of the Missal strip, the Reference rail and the full map shows `Compare with Ordinary Form` after `Mass Reference`; a synthesized click does not also navigate.
6. From the Missal strip on 2026-12-22 (Gloria omitted), the Gloria control's menu offers the entry and the dialog shows the Gloria article with `Open article in Mass Reference`, which opens that article; opened from inside the same article, that button is absent.
7. Keyboard: ContextMenu or Shift+F10 on a focused station opens the same menu; the comparison section is reachable by reading order in every article.
8. The comparison section and official link are present for all 37 articles regardless of the switch.
9. At 360 px, tapping an article in the list, a rail station, or a shared reference link scrolls the article heading into view and moves focus to it; typing in the search box does not scroll.
10. Listening (Kokoro narration), highlights and notes on Reference articles behave as before, with the same node keys.
11. `npm test` passes for `tests/massReference.test.ts`; the type check and lint used by the release driver pass. Build and release only through the sanctioned release train; nothing here is claimed as built or verified until observed.

### L.45 — Listening follows the spoken word and belongs to the reader that started it (SM-LISTEN-FOLLOW-20261224)
**Metadata:** owner/operator Robin; drafted 2026-12-24 Toronto; canonical repository rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05, master at b033d79de4b87838e26efcff38f67cc166728d6d, source reservation v3.26.68252. **Status: approved by the operator 2026-12-24 with the two decisions recorded in L.45.7 and L.45.8; CHECKLIST tasks and code may cite this section once DOCS/ARCHITECTURE-SIGNOFF.md records it.** Numbered L.45 because L.41/L.42 are in PR 22 and L.43/L.44 in PR 25. Origin: consolidation of the retired `sanctissimissa-lite-dec-7-2026-5-37-08-pm` folder. Its commit c90f888 (2026-12-22, preserved in tag `archive/original-folder-2026-12-24`) changed `src/ui/SectionReader.tsx` and `src/ui/BilingualText.tsx` to do what this section describes, but it calls a controller method `ownsPassage` that was never written in any folder, branch or tag, so that code was never complete and never ran. This section specifies the finished behaviour. It changes reader presentation and audio ownership only: no change to Kokoro synthesis, model acquisition, voices, timing, the mini player's controls or any liturgical text (L.30–L.32 stand).

**Problem today (master):** (1) The fixed mini player at the bottom of the window covers the line being read, and nothing scrolls the text as the voice advances. (2) The reader decides "this section is the one being read" by the section's corpus key alone. The same key can be on screen in more than one reader at once or in a different day's context (for example a passage shown in the Mass reader and again in a nested library or reference reader), so two places light up and highlight together. (3) A section folded away keeps being read with nothing visible. (4) When the listener has a text selection on the line being read, the selection highlight and the word highlight are drawn on top of each other and split the line incorrectly.

**L.45.1 Ownership — plain words.** Exactly one reader on screen owns a reading: the reader in which the listener pressed Listen. When a reader starts a reading it hands the audio controller a private "return to my passage" handle. The controller keeps that handle with the reading. Any reader can then ask the controller "is the reading in progress the one I started?", and the controller answers yes only to the reader whose handle it is holding. Only the owning reader shows the reading state on a section, highlights words, scrolls, or unfolds. Every other reader showing the same passage stays quiet.

**L.45.2 Controller contract.** `KokoroTtsController` (`src/core/tts/kokoroEngine.ts`) gains two methods. Read-only: `ownsPassage(handle: () => void): boolean`, true exactly when a reading request is active (state `loading`, `playing` or `paused`) and `handle` is the identical function passed as `onJumpToPassage` in that request's `SpeakSectionRequest`; false in every other case, including after `stop()`. It has no side effects and emits no state. Release: `releasePassage(handle: () => void): void` as specified in L.45.7. `SpeakSectionRequest`, `TtsPlaybackState`, `speakSection`, `stop`, `pause`, `togglePlayPause`, `jumpToPassage` and `getActiveEnglishText` keep their existing signatures.

**L.45.3 Which section is "being read".** In the owning `SectionReader`, a section is the active section only when all hold: the reader owns the reading (L.45.2); the section is not heading-only; its anchor equals the anchor on which Listen was pressed; the reader's passage context (source view, source date, source hour) equals the context at the moment Listen was pressed; its corpus key equals the controller's `activeNodeKey`; and its English text equals the controller's active English text. The `tts-speaking` class, the Listen button's active/pause state and label, and the karaoke word highlight are driven by this active section and by nothing else. If the reader owns the reading and no section satisfies these conditions any longer (the day, hour or content changed underneath it), the reader stops the reading.

**L.45.4 Keeping the spoken word in view.** While the owning reader's active section is `playing`, on every word advance the reader checks whether the highlighted word (or the section heading before the first word is known) lies fully, with a 12 px margin, inside the visible reading area. The visible reading area is the window, reduced at the bottom by the mini player when the player horizontally overlaps the word, and clipped by every ancestor that scrolls or clips vertically (this is what makes nested readers work). If the word is outside that area the reader scrolls it to the vertical centre of the area instantly (no animation). If it is already visible nothing moves. A zero-content spacer as tall as the mini player is added after the last section of the owning reader while a section is active and unfolded, so the final words can also clear the player; it is removed when the reading ends. Nothing scrolls while paused or loading.

**L.45.5 Return to the word.** Pressing the mini player's existing "Jump to active passage" control calls the owner's handle; the owning reader then unfolds the active section if needed and scrolls the spoken word to centre even if it is already visible, in any playback state. If no reader owns the reading the controller's existing fallback (scroll to the section by corpus key) is unchanged.

**L.45.6 Folding.** Pressing Listen on a folded section unfolds it. If the active section is folded while its reading is `playing` or `loading`, it unfolds again. Folding the active section by its heading while it is unfolded pauses the reading first, then folds; it stays folded while paused.

**L.45.7 Leaving the screen (operator decision 2026-12-24: audio keeps playing).** Audio continues across navigation exactly as today; the mini player survives moving between Mass, Office, Scripture, Mass Reference and Library. When the owning reader is removed from the screen it does not stop the reading: the controller simply keeps the reading and the handle of a reader that no longer exists, so no mounted reader owns it, no section is highlighted or scrolled anywhere, and the mini player's jump control calls the retained handle, which has no effect on screen. To keep the jump control useful in that state, the owning reader, as it is removed, calls a second new controller method `releasePassage(handle: () => void): void`, which clears the stored handle only when it is the identical function (otherwise does nothing) and leaves playback untouched; after release the controller's existing corpus-key fallback serves the jump control and `ownsPassage` is false for every handle. A reader that is removed never stops, pauses or releases a reading it does not own, so opening and closing a secondary or nested reader cannot disturb audio started elsewhere. Returning to the original screen mounts a new reader with a new handle; it does not re-acquire the reading, and pressing Listen there starts a new reading as today. The alternative of stopping the audio on leaving (as in c90f888) is rejected.

**L.45.8 Follow preference (operator decision 2026-12-24: always on).** There is no follow preference. L.45.4 is always in force, the storage key `sm.tts.follow` that c90f888 read is not read or written, and no control is added to the mini player.

**L.45.9 Selection and word highlight.** In `src/ui/BilingualText.tsx`, on the one line that currently carries the karaoke word highlight, the selection-echo mark is not drawn (in both the split and interleaved layouts and in `TextLines`); the word highlight alone is rendered on that line. The selection itself, its annotation anchors and its echo on every other line are unchanged, and the echo on that line returns when the word highlight moves on.

**L.45.10 Wording.** The Listen button tooltip becomes exactly "Listen in English and follow the highlighted words". Its visible labels "♪ Listen" and "❚❚ Listening" and its aria-labels are unchanged.

**Files:** `src/core/tts/kokoroEngine.ts` (L.45.2 and the release method of L.45.7 only), `src/ui/SectionReader.tsx` (L.45.3–L.45.7, L.45.10; hand-merged onto master's current file, which since c90f888's base carries the L.37 rubric and annotation-relocation changes that must be preserved unchanged), `src/ui/BilingualText.tsx` (L.45.9), and focused tests. `src/ui/tts/AudioMiniPlayer.tsx` is not changed. No new dependency, no new storage key, no change to any other reader host.

**Acceptance:** unit: `ownsPassage` is false when idle, true only for the starting handle while loading/playing/paused, false for any other function and false after `stop()`; `releasePassage` with the owning handle makes `ownsPassage` false and leaves status, elapsed time and active corpus key unchanged, and with any other function changes nothing. Component (existing test harness, real `SectionReader`): two readers mounted with the same corpus key — pressing Listen in the first marks exactly one section in the first and none in the second; unmounting the second leaves the reading running and still owned by the first; unmounting the first leaves the reading running with no owner; changing the first reader's source date stops it; pressing Listen on a folded section unfolds it; folding the active section pauses; a line with both a selection echo and the active word renders one highlight. Real application, phone width and desktop width, signed Android build and desktop build: start a long passage in Mass, Office, Scripture and a Library reader, confirm the spoken word never sits under the mini player through the last word, confirm "Jump to active passage" returns to the word after scrolling away, and confirm that navigating to another view keeps the audio playing with the mini player present (L.45.7). Existing L.30 Kokoro acceptance and L.37 rubric acceptance are re-run unchanged.

### L.46 — Android start-up memory, system bars and the Back button (SM-ANDROID-START-20261224)
**Metadata:** owner/operator Robin; drafted 2026-12-24 Toronto; canonical repository rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05, master at 935f21d. **Status: DRAFT, awaiting operator signoff. Until DOCS/ARCHITECTURE-SIGNOFF.md records it, no CHECKLIST task and no code may cite this section.** Precipitating incident: signed Android build v3.26.68252, opened on an emulator on 2026-12-24, crashed on 3 of 5 re-openings with `java.lang.OutOfMemoryError` in `Rust.handleRequest`; the page title was drawn under the clock, the bottom navigation under the gesture bar, and the system Back button closed the whole application while the "Why is the Gloria omitted?" window was open. In v3.27.68439 a long press on a Mass stop also started Android's own text selection on top of our menu. This section changes only how the corpus bytes travel, where Android draws the page, what Back does, and which of our controls count as selectable text. No liturgical text, corpus content, query, screen layout inside the page, voice or commerce behaviour changes.

**L.46.1 Cause of the crash.** `load_corpus` returns all of `missal.db` (197,292,032 bytes in v3.26.68252) as one response. On Android the WebView request bridge turns each response into one Java byte array, and Android limits an application's Java memory per device (`dalvik.vm.heapgrowthlimit`). On a device whose limit is 192 MB (201,326,592 bytes) the array fits only when almost nothing else is in Java memory, so the start succeeds or fails by chance. With a 256 MB limit the same APK opened 5 times out of 5. `largeHeap` is rejected as the remedy: the limit it grants differs per device and the single array would still grow with the corpus.

**L.46.2 Corpus transport contract.** The native command `load_corpus` is removed and replaced, on every native platform (Android, Linux, Windows, macOS), by two commands in `src-tauri/src/lib.rs` over the same embedded `MISSAL_DB`:
- `corpus_length() -> u64`: the exact number of bytes in `MISSAL_DB`.
- `load_corpus_chunk(offset: u64, length: u32) -> Result<tauri::ipc::Response, String>`: the raw bytes `offset .. offset + length`. It returns the error `"corpus chunk out of range"` when `length` is 0, `length` exceeds 4,194,304, or `offset + length` exceeds `corpus_length()` (computed without overflow). It never returns a short chunk.

`loadCorpusBytes()` in `src/core/data/loadCorpus.ts` keeps its name, signature and return value. In the native application it calls `corpus_length`, allocates one `Uint8Array` of that length, then requests chunks strictly one after another, each of `CORPUS_CHUNK_BYTES = 4_194_304` except the last, which has the remaining length, and copies each into place before requesting the next. A chunk whose received length differs from the requested length throws `corpus chunk at <offset>: expected <n> bytes, received <m>`. After the last chunk the first 16 bytes must equal `SQLite format 3` followed by a zero byte, otherwise it throws `corpus is not a SQLite database`. There is no retry, no partial result and no second path: an error reaches the existing "unavailable" state in `App.tsx`. The present corpus takes 48 requests; the largest Java array the corpus can cause is 4 MB whatever size the corpus reaches. The web branch (`fetch('/missal.db')`) is unchanged, and `CorpusDb.open` still receives identical bytes on every platform. This supersedes the `load_corpus` wording in the current-code table, the `loadCorpusBytes` and `load_corpus` entity rows and the native half of decision 18's "existing path"; decision 18's Play Asset Delivery target is untouched.

**L.46.3 System bars.** `MainActivity.kt` keeps `enableEdgeToEdge`, called with `SystemBarStyle.dark(Color.TRANSPARENT)` for both the status bar and the navigation bar, so the system draws light icons on both. After `super.onCreate` it sets the background of the view `android.R.id.content` to the opaque colour `#352A20` and installs one `ViewCompat.setOnApplyWindowInsetsListener` on that view, which sets its padding to: left, top and right from `systemBars() or displayCutout()`, and bottom from the larger of that value and `ime()`; it then returns `WindowInsetsCompat.CONSUMED`. The page therefore occupies exactly the area between the status bar and the navigation or gesture bar, in portrait and landscape, and shrinks above the on-screen keyboard. The strips behind the bars are that one dark brown in every theme. Because the insets are consumed, the page's existing `env(safe-area-inset-*)` rules evaluate to 0 on Android and stay as they are for other platforms. No CSS changes for this.

**L.46.4 Back closes what is on top first — one rule for every window.**

*The rule.* A **layer** is anything that floats over the page, that the person opened, and that can be closed without leaving the page: a window, a menu, a box, a drawer. Back (system button, gesture or browser button) closes the newest layer opened on the current screen and does nothing else; with no such layer it goes to the previous screen as today; on the opening screen with nothing open it leaves the application. Every layer, present and future, obeys this through one hook, and a test (below) fails when any floating element in the source is neither a layer nor on the closed list of things that are not layers. No component handles Back itself.

*The module.* New `src/ui/backLayers.ts` exports exactly:
- `BACK_LAYER_NAMES`, the closed `as const` list of the names in the first table below, and its type `BackLayerName`.
- `useBackLayer(name: BackLayerName, open: boolean, close: () => void): void`. While `open` is true one record `{ id, name, index, close }` is in the module's list, newest last; `close` is always the latest function passed. The record leaves the list when `open` becomes false, or the component is removed, for any reason (Close button, outside tap, Escape, scrolling, choosing an entry). Callers do nothing else, whatever their buttons do.
- `initBackLayers(): void`, called once in the mount effect of `App.tsx` in place of its present `history.replaceState`; it writes the opening entry `{ view: 'map', panel: false, index: 0 }`.
- `pushScreen(view: View, panel: boolean): void`, which replaces the one `history.pushState` in `App.tsx` and writes `{ view, panel, index: current + 1 }`.
- `handleBackLayerPop(state: unknown): boolean`, the first statement of `App.tsx`'s `onPop`: `if (handleBackLayerPop(e.state)) return;`.
- `backToPreviousScreen(): void`, which replaces the three direct `history.back()` calls in `App.tsx` (the About page shown while the corpus loads, the meaning panel's Close, and "Return to annotations"). It marks the next `popstate` as a screen change, so a drawer that happens to be open does not absorb it.

*How it works.* Opening a layer does not normally touch the history. The module knows the `index` of the entry on show. On `popstate`, `handleBackLayerPop` decides in this order:
1. The arrival is the one the module itself asked for (it keeps the expected index, dropped after 500 ms): record the index, return true.
2. `backToPreviousScreen` asked for it, or the arriving index is not lower than the current one (the browser's Forward button): record the index, return false.
3. The newest record's `index` is at least the current index, so a layer is open on this screen: remove it, call its `close`, ask the browser to return to the current entry with `history.go(current − arrived)`, and return true. The view, the panel, the notes and `fromPop` are untouched.
4. Otherwise: record the index and return false; `onPop` changes the screen as today.
After every screen change, records whose `index` is above the new current index are lowered to it. Therefore a drawer left open while the person moves to another screen does not get in the way: Back first returns to the screen where it was opened, then closes it.

*The opening screen.* There is no earlier entry to arrive from, so Android would close the application without telling the page. When a layer opens while the current index is 0, the module pushes one **shield** entry, a copy of the opening entry with `index: 1, shield: true`, and gives the layer index 1. Back from the shield closes the newest layer; if others are still open the module returns to the shield, otherwise it stays on the opening entry. When the last layer closes by other means, the module waits one timer turn (`setTimeout` 0) and, if the shield is still the current entry and no layer is open, steps back off it by rule 1. If the same action changed the screen, the new screen's entry lies above the shield; on arriving back at a shield with no layer open, the module lets `onPop` restore the opening screen and at once steps back off the shield by rule 1. The person never presses Back twice for one thing.

*The layers* (closed; baseline master 935f21d). `close` is the function the element's own Close or Escape uses today.

| Name | What the person sees | File | `open` is true while |
|---|---|---|---|
| `explanation` | "Why is the Gloria omitted?" and the other explanations | `LiturgicalExplanation.tsx` | the dialog is open (new `isOpen` state, set in `open`, cleared in `onClose`) |
| `of-comparison` | Ordinary Form comparison | `OrdinaryFormComparisonDialog.tsx` | `article` is not null |
| `more-menu` | More resources | `App.tsx` | `moreOpen` on a phone |
| `date-flyout` | Choose a date | `App.tsx` | `dayFlyout` and `railCollapsed` |
| `presentation-tray` | Presentation settings drawer | `App.tsx`, `TrayPanel.tsx` | `trayOpen` in the Missal reader or Office |
| `route-picker` | the list of stops | `MapStrip.tsx` | `choose` |
| `mass-branch` | a Mass stop's details | `MapStrip.tsx` | the branch is open and `(hover: hover)` does not match |
| `map-menu` | long-press or right-click menu on a map stop | `MapInteraction.tsx` | `point` is set |
| `scripture-chapters` | a book's chapters | `ScriptureStrip.tsx` | `panel` is set and `(hover: hover)` does not match |
| `selection-menu` | the menu on selected text | `SectionReader.tsx` | `menu` is set |
| `note-box` | the box for writing a note on selected text | `SectionReader.tsx` | `noteFor` is set; Back acts as its Cancel |
| `annotation-menu` | the menu on a saved annotation | `AnnotationIndex.tsx` | `menu` is set |
| `about-viewer` | enlarged photo or video in About | `AboutView.tsx` | the viewer is shown |
| `purchase-sheet` | purchase options for a book | `BookstoreView.tsx` | the sheet is shown |
| `diagnostics` | the diagnostics window | `DiagnosticsWindow.tsx` | `open` and not popped out into its own window |
| `guided-tour` | the running tour card | `OrientationGuide.tsx` | `active`; Back acts as its Done |

On a device with a mouse the Mass stop details and the chapter list are hover cards that vanish when the pointer leaves, so there they are not layers. Choosing "Annotate" replaces the selection menu by the note box in one step; choosing "Compare with Ordinary Form" replaces a menu by the comparison: in both cases one Back closes what is then on show and no trace of the menu remains.

*Floating things that are not layers* (closed list `NOT_A_LAYER` in the test, class name and reason):

| Class | Reason |
|---|---|
| `map-flyout`, `xlate-callout`, `reference-of-callout` | hover or focus hints; they vanish by themselves |
| `inspector-overlay` | the meaning and journal panel; already a screen of its own in the history |
| `lost-passage` | belongs to the passage screen; Back already does what its only button does |
| `annx-menu-scrim` | the backdrop of the annotation menu |
| `inspector-open-btn`, `tray-handle`, `sam-update-chip`, `version-tag` | a button or label that is always there |
| `tts-mini-player` | the audio player; Back must not stop the reading (L.45) |
| `orientation-offer` | the tour offer; the application showed it, it does not cover the page, and Back must not answer it for the person |
| `tour-spotlight`, `tour-spotlight-cutout`, `tour-spotlight-halo` | drawing around the tour's target |
| `jsc-toast`, `sm-splash` | a passing message; the start-up picture |
| `chat-badge`, `chat-panel`, `model-picker-content`, `model-picker-menu` | the chatbot, which Lite does not include. The test also checks that no file reachable from `src/main.tsx` imports `ChatView.tsx`, `ChatBadge.tsx` or `ModelPicker.tsx`; when the chatbot is added these four leave this list |

*Outside the rule:* windows drawn by Android itself (date wheel, drop-down lists, keyboard, full-screen video, the store's payment sheet) already take Back before the page sees it. The editor's own small link box (CKEditor) is drawn by that library and is not covered.

*The test that catches a missed window.* `tests/backLayers.source.test.ts` reads every `.tsx` file under `src` with the TypeScript parser already installed, and every `.css` file under `src`. An element is **floating** when any of these holds: its tag is `dialog`; its `role` is `dialog`, `alertdialog` or `menu`; it has `aria-modal`; one of the literal class names in its `className` (template literals included) is given `position: fixed`, or `position: absolute` with a `z-index` of 50 or more, by any rule in those files (where the rule needs several classes and `className` contains an expression, one of them is enough); its inline `style` sets `position` to `fixed`; or it is the first argument of `createPortal`. Every floating element must carry either `data-back-layer="<name>"` with a name from `BACK_LAYER_NAMES`, or a class in `NOT_A_LAYER`; otherwise the test fails and prints the file, the line and the sentence "This window does not close with the Back button: call useBackLayer or add it to NOT_A_LAYER with a reason." It further fails when a name has no element, no `useBackLayer('<name>', …)` call, or more than one such call in the source; when a `NOT_A_LAYER` class no longer exists; when `history.back`, `history.go`, `history.pushState` or a `popstate` listener appears outside `backLayers.ts` and the one `onPop` in `App.tsx`; and when a style object assigned in code sets `position` to `fixed` anywhere but the two chatbot-only panel hosts in `MeaningPanel.tsx` and `JournalSidecar.tsx`. The test contains a sample component with an unregistered window and asserts that it is reported, so a scanner that has stopped seeing windows also fails. Its limit: an element made to float only by a style computed at run time is not seen.

**L.46.5 A long press opens our menu, not Android's as well.**

*What happened (v3.27.68439, emulator, 2026-12-24).* A finger held on a Mass stop opened our menu under the finger; Android then began its own text selection on the menu's first word ("Read"), with its Copy / Share / Select all / Read aloud bar and its two handles drawn over our menu. In a reader, a word is selected on purpose before our menu opens, but the two handles stayed on the screen, over the comparison window, after "Compare with Ordinary Form" was chosen.

*Rule 1: our controls are not selectable text.* `useMapInteraction` in `src/ui/MapInteraction.tsx` adds `'data-press-menu': ''` to the `handlers` it returns, so every control with a long-press menu carries it. `src/styles.css` gains one rule:

`[data-press-menu], .mass-context-menu, .ctx-menu > .sel, .ctx-menu button { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }`

The note box is also a `.ctx-menu`; its editor is not matched by this rule, so writing, selecting and pasting in a note are unchanged. No prayer, reading, reference text, comparison text or book text is matched.

*Rule 2: choosing an entry ends the selection.* The selection menu in `src/ui/SectionReader.tsx` and the menu in `src/ui/AnnotationIndex.tsx` get `onClickCapture` on the menu element: when the click is on a `button`, it calls `window.getSelection()?.removeAllRanges()` before the entry's own action runs. Every entry already works from the words, line and range stored when the menu opened, not from the live selection, so Copy, Share passage, Highlight, Annotate and all others act on the same words as before. This holds on every platform.

*Selecting and copying stay possible.* Holding a finger on a word in a text still selects that word, shows Android's two handles and opens our menu, whose Copy entry copies the selected words. The handles stay while the menu is open. Dismissing the menu without choosing an entry does not end the selection by our doing; Android ends it as usual when the person taps elsewhere. Android's own bar is not blocked anywhere: where our menu does not take the press, such as the comparison window, About and the note editor, Android's selection and its Copy work as they do in any application. Nothing in `MainActivity.kt` changes for this.

*Tried before writing.* Both rules were injected into the installed v3.27.68439 on the emulator. Holding a Mass stop then showed our menu alone, with an empty selection; holding the word "Missale" in Mass Reference still selected it, with handles and our menu; choosing the comparison left no handles over the window.

**Files:** `src-tauri/src/lib.rs`, `src/core/data/loadCorpus.ts`, `src-tauri/gen/android/app/src/main/java/mba/robin/helloword/MainActivity.kt`, new `src/ui/backLayers.ts`, the component files named in the L.46.4 layer table, `src/styles.css` (the L.46.5 rule), new `tests/pressMenu.source.test.ts`, new `tests/backLayers.test.ts` and `tests/backLayers.source.test.ts`, and focused tests for L.46.2. No new dependency, permission, manifest entry or storage key.

**Acceptance.** Rust unit tests: `corpus_length` equals the asset size; concatenated chunks hash to the same SHA-256 as `assets/missal.db`; zero length, 4,194,305 bytes and a range one byte past the end each return the error. TypeScript tests with a substituted `invoke`: requests are sequential and cover a length that is and is not a multiple of the chunk size; a short chunk and a wrong header each throw the stated message; the web branch still fetches `/missal.db`. `tests/backLayers.test.ts`, with a substituted history that behaves like the browser's: Back with one layer open closes it and leaves the screen; two layers close newest first; Close leaves no extra Back press, on the opening screen and on a later one; a menu entry that changes the screen, then Back, returns to the screen before; a menu replaced by a window needs one Back; a drawer left open across a screen change closes only after Back has returned to its screen; the meaning panel's Close with the drawer open closes the panel; the browser's Forward closes nothing; Back on the opening screen with nothing open is not intercepted. `tests/backLayers.source.test.ts` passes. Signed APK on an API 35 emulator with `heapgrowthlimit` 192 MB: 20 consecutive cold starts reach the opening screen, with no `OutOfMemoryError` in the log. The same APK with gesture navigation and with three-button navigation, portrait and landscape: the title and the bottom navigation are fully clear of the system bars, and a journal entry being typed stays above the keyboard. On that APK every name in the L.46.4 layer table is opened and closed with one Back, on the opening screen where it can be opened there and otherwise on its own screen, and the screen behind it is unchanged; two Back presses 150 ms apart with one layer open close the layer and then go back one screen; Back on the opening screen with nothing open leaves the application at the first press. `tests/pressMenu.source.test.ts` fails when the L.46.5 style rule is missing or differs, when `useMapInteraction` does not return `data-press-menu`, or when either menu lacks the capture handler. On the same APK: a 900 ms press on a Mass stop, a Mass Reference stop and the "Why is the Gloria omitted?" control each shows our menu with an empty `window.getSelection()` and no Android bar; a 900 ms press on a word in the Missal, Office, Scripture and Mass Reference selects it and opens our menu, Copy puts exactly that word on the clipboard, and a handle can be dragged to widen the selection; after any entry is chosen no handle is on the screen; text can be selected and pasted in the note box, and selected with Android's own Copy in the comparison window. Desktop builds open the corpus through the same two commands.

### L.47 — Listening is made faster than speech where the device can, never plays with long silences, and speaks only what is read aloud (SM-LISTEN-FAST-20261224)
**Metadata:** owner/operator Robin; drafted 2026-12-24 Toronto; canonical repository rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05, master at 935f21db3658a0b678bf9808cc53b8cbe4e2b488, source reservation v3.28.68477. **Status: DRAFT, awaiting operator signoff. Until DOCS/ARCHITECTURE-SIGNOFF.md records it, no CHECKLIST task and no code may cite this section.** This text replaces the earlier draft of the same number (SM-LISTEN-START-SOONER-20261224, draft PR 30, commit 9901436), which was never signed: what that draft said about playing piece by piece, saving, and the progress wording is carried here where it is still right, and revised where the measurements below changed it. It amends, and only as stated here: L.30.2 ("portable WASM, CPU single thread where isolation is unavailable", and the 8-bit file as the only voice model), L.31 ("Keep existing per-file pinned model manifest and worker") and L.32.2 ("No new model inference runtime"). Unchanged: L.45 (ownership, following, folding), the 28 voices, the consent and metered-connection gates, the shared-folder layout and its checks, and every liturgical text. The Latin voice is not part of this section.

**Evidence (measured 2026-12-24 on built web application v3.27.68439 and on a scratch harness using the same packages and the byte-identical runtime file; 4-core idle cloud machine, Xeon 2.3 GHz, no graphics card; passage: Introit of 24 December, 96 words, 34.3 s of speech; full tables, the four listening samples and the scripts are in the project files under `english-voice-speed/`).**

| How the sound is made | Seconds to make 34.3 s of speech | Compared with speaking |
|---|---|---|
| As shipped: in the page (WebAssembly), 1 thread, 8-bit file (92 MB) | 95 to 110; first sound after 101 s | 2.8 to 3.2 times slower |
| In the page, 1 thread, full-precision file (325 MB) | 82 | 2.4 times slower |
| In the page, 4 threads, 8-bit | 60 | 1.7 times slower |
| In the page, 4 threads, full precision | 35 | about equal |
| Native ONNX Runtime on the processor, 1 thread, full precision | 23 | 1.5 times faster |
| Native, 4 threads, 8-bit | 20 to 25 | 1.4 to 1.7 times faster |
| Native, 4 threads, full precision | 10; first piece after 0.8 s, longest piece 1.8 s | 3.4 times faster |

Making the sound is 99.7 % of the time (turning the text into sound symbols took 0.3 s in all, handing the result to the player under 0.1 s). Three causes stack: one thread (`numThreads = 1` in `kokoro.worker.ts`); WebAssembly instead of native code (about 3.5 times per thread); and the 8-bit file, which was slower than the full-precision file in every pairing tried. Serving the same build with the two isolation headers changed nothing, because the thread count is fixed at 1. The operator's observed six minutes for the same passage was 3.8 times this machine's 95 s and came from other load on that computer. A machine check of the words (speech recognition per sentence) heard all 89 expected words in the 8-bit and the full-precision output alike; no person has yet compared them by ear. Defects seen in the same run: the scripture references "(Ex 16:6-7)" and "(Ps 23:1)" and the bare "v." were spoken as pieces of their own (4 of 10 pieces, about 7 s of the 34 s), and the repeated antiphon was made twice.

**L.47.1 Behaviour, in plain words.** (1) On the desktop and Android applications the sound is made by native code using several processor cores, from the full-precision voice file; on the test machine that is more than three times faster than speech, so a reading starts about a second after Listen and never stops to wait. (2) In the browser the sound is still made inside the page; it uses several cores only where the page is isolated (L.47.5), and until then it stays slower than speech. (3) Wherever making is slower than speaking, the reading does not start and stop: the application waits, showing how far along it is, until enough is ready to play to the end without a pause (L.47.9). (4) Scripture references standing on a line of their own are not spoken, and a sentence that occurs twice in a passage is made once (L.47.7). (5) The first download no longer appears stuck at 99 % (L.47.11). Same Listen button, mini player, voices and highlight.

**L.47.2 Who does what (closed set).** Two steps exist and stay separate everywhere: *text to numbers* (the sentence is turned into sound symbols and then into the model's token numbers) and *numbers to sound* (the model). `T` below is the thread count of L.47.4.

| Platform | Text to numbers | Numbers to sound | Threads |
|---|---|---|---|
| Linux, Windows, macOS application | the page's worker, exactly as today (kokoro-js 1.2.1, Transformers 3.5.1 tokenizer, pinned) | native ONNX Runtime, called from Rust (L.47.3) | `T` |
| Android application | the same worker | native ONNX Runtime, called from the Kotlin plugin (L.47.3). **Unproven until timed on a real phone (L.47.16).** | `T` |
| Web version, page isolated (`crossOriginIsolated` true) | the same worker | the same worker, WebAssembly runtime as today | `T` |
| Web version, page not isolated | the same worker | the same worker, WebAssembly runtime as today | 1 |

No other combination exists. The native engine is never used in the browser and the in-page model is never loaded in the desktop or Android application. If the native engine cannot start or fails, the reading fails with its message (L.47.10); the application does not quietly fall back to the slow in-page model, and never to system speech (L.30.2).

**L.47.3 The native engine.**
- *What it receives.* Only numbers. Two new Tauri commands in a new file `src-tauri/src/kokoro_native.rs`:
  - `kokoro_native_control(request)`, JSON in and out. `{"op":"load","model":{"repo","path","sha256","byteLength"}}` locates that file by the same lookup and in the same order the shared-asset store uses for model files on that platform (shared `mba.robin` folder first, then the application's own store; L.31, and L.49.4 step 2 once signed), checks its size and SHA-256 against the values passed (which come from the application's pinned list, never from the folder), opens it and replies `{"threads":T,"loadMs":<n>}`. A second `load` of the same SHA-256 replies at once; a `load` of a different file closes the first. `{"op":"unload"}` closes it. One model is open at a time.
  - `kokoro_native_synthesize(request)`, JSON in, raw bytes out (`tauri::ipc::Response`). Request `{"ids":[…],"style":[…],"speed":1}`: `ids` is the token list exactly as the tokenizer returned it (1 to 512 integers, padding tokens included); `style` is the 256 numbers of the chosen voice for that token count (the same slice the worker takes today: offset `256 × min(max(tokens − 2, 0), 509)` in the voice file); `speed` is always 1 (playback rate is applied by the player, as today). The model is run with inputs `input_ids` (64-bit integers, shape 1 × n), `style` (32-bit floats, 1 × 256), `speed` (32-bit float, 1) and its output `waveform` is returned as 24 kHz mono signed 16-bit little-endian samples, each `round(clamp(x, −1, 1) × 32767)`. An empty waveform is the error "Invalid Kokoro waveform". Requests are served one at a time in arrival order.
- *Desktop.* Rust crate `ort`, pinned `=2.0.0-rc.15` with its default features (licence MIT or Apache-2.0; it downloads Microsoft's ONNX Runtime, licence MIT, at build time and links it into the application). It is a release candidate; no stable 2.x release exists as of 2026-12-24, so the exact version is pinned and changed only by amendment. Declared for every target except Android. The file is opened by its path in the folder; the page never holds it.
- *Android.* Microsoft's own package `com.microsoft.onnxruntime:onnxruntime-android:1.22.0` (licence MIT; checked 2026-12-24: 28.5 MB, with native libraries for arm64-v8a, armeabi-v7a, x86 and x86_64, the four the application ships under L.32), added to `app/build.gradle.kts`, and a new plugin class `KokoroNativePlugin.kt` registered by `kokoro_native.rs` the way `SharedAssetsPlugin` is registered. Rust forwards both commands to it. A file in the picked shared folder is opened read-only through the system's file descriptor, mapped into memory (`FileChannel.map`, read-only) and given to `OrtEnvironment.createSession(ByteBuffer, SessionOptions)`; if mapping is refused, it is read in 1,048,576-byte steps into one direct buffer of the file's size and that buffer is used. A file in the application's own store is opened by path. The 325 MB never passes through the page or the Java heap. Sound comes back to Rust as base64 text and Rust returns raw bytes to the page.
- *Size.* The Android package grows by about 28.5 MB of download (the four libraries are 13 to 22 MB each before compression). The desktop growth has not been measured.

**L.47.4 Threads.** `T = min(4, max(1, n))`, where `n` is the number of logical processors the platform reports (`std::thread::available_parallelism`, `Runtime.availableProcessors()`, `navigator.hardwareConcurrency`). The cap is 4 because nothing above 4 has been measured. Native: intra-operation threads `T`, inter-operation threads 1, all other runtime settings at their defaults. In the page: `env.backends.onnx.wasm.numThreads = T` when the worker's `self.crossOriginIsolated` is true, otherwise 1; `proxy` stays false.

**L.47.5 The browser, and why the live site is not isolated by this section.** Threads in a page need the page to be "cross-origin isolated", which the server grants with two response headers (`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` or `credentialless`). Checked 2026-12-24:
- The live site `lite.sanctissimissa.com` is published to Surge (`scripts/deploy-web.mjs`) and sends neither header. Surge's documentation lists every file that configures a project (`CNAME`, `.surgeignore`, `200.html`, `404.html`, `robots.txt`, `ROUTER`, `AUTH`, `CORS`); none sets response headers other than cross-origin access. Surge cannot send them. `netlify.toml` in the repository could (Netlify supports custom headers) but nothing is published there.
- The headers can instead be added by the page's own service worker, which the application already has. That works only from the second visit and only where a service worker runs.
- Isolation changes more than threads. Every frame and every resource the page embeds from another site must itself opt in. The web bookstore purchase uses RevenueCat's web SDK (`@revenuecat/purchases-js`, `src/core/entitlements/web.ts`); Stripe's payment frames do not opt in and are blocked on an isolated page (stripe/stripe-js issues 417 and 634, open, no date given). That RevenueCat's web checkout runs in Stripe frames is this section's reading of RevenueCat's product, not something tested in this application. `credentialless` is not supported by Safari. The voice download itself (a cross-origin `fetch` to huggingface.co, which grants access) and links that open new tabs are not affected.
- Android's built-in web view does not support isolation at all (Chromium issue 404645676, open), which is why Android uses the native engine and not threads in the page.

Therefore this section **does not turn isolation on anywhere**. The worker reads `self.crossOriginIsolated` and uses `T` threads when it is true and 1 when it is not, so nothing more is needed in the voice code on the day the site is isolated. Whether to isolate the live site (moving it to a host that sends headers, or using the service worker) is a separate operator decision, because it trades faster listening in the browser against the web purchase, and it must be tested with a real web purchase first. Until then, in the browser: same speed per sentence as today, with the waiting rule of L.47.9 instead of silence, and the savings of L.47.7. Making sound on the graphics card (WebGPU) needs no isolation but could not be measured (the test machine has none) and is not part of this section.

**L.47.6 The worker.** `src/core/tts/kokoro.worker.ts` keeps its message protocol and gains: (1) `init` carries `mode`. `mode: "text"` (desktop and Android applications) loads only the tokenizer files (`config.json`, `tokenizer.json`, `tokenizer_config.json`); no model and no WebAssembly runtime are loaded. `mode: "full"` (browser) loads tokenizer and model as today, with `dtype: "fp32"` for the full model and `"q8"` for the compact one (L.47.12) and the thread count of L.47.4. (2) In `text` mode a `generate` request replies `{ ids, style }` and no samples: the worker's existing subclass of `KokoroTTS` overrides `generate_from_ids`, which kokoro-js 1.2.1 calls from `generate` after its own text step, so the text step is exactly the one that runs today and kokoro-js is not modified. (3) In `full` mode the reply's samples are 16-bit integers made by the formula of L.47.3. The controller, not the worker, calls `kokoro_native_synthesize`, through a new module `src/core/tts/nativeKokoro.ts` that exports `usesNativeKokoro()` (true exactly in the Tauri desktop and Android applications), `loadNative(file)`, `synthesizeNative(ids, style)` and `prefersFullModel()` (true when `usesNativeKokoro()` or the page is isolated).

*Keeping the eSpeak question open.* The text step is the only place the eSpeak-based `phonemizer` package is used. The native engine receives numbers and contains no text code; nothing native in this section includes eSpeak, and no speech toolkit that bundles its own copy (sherpa-onnx, piper) is added. Replacing the text step later (see project note "GPL components") changes the worker alone and leaves L.47.2 to L.47.5 untouched. This section neither settles nor worsens that question.

**L.47.7 What is spoken.**
- *Scripture references.* The corpus marks a reference as a line beginning with `!` (for example `!Ex 16:6-7`); the reader shows it in brackets on its own line (`scrubMacros`), and that bracketed line is what reached the voice. In `tokenizeEnglishLines` (`src/core/tts/wordTiming.ts`), a line whose trimmed text matches `CITATION_LINE = /^\((?:\d\s*)?[A-Za-z]\S*\s*\d+(?:\s*[-,;:]\s*\d+)*[a-z]?\.?\)[.,;:]?$/` yields no words: it is not spoken, has no timing, and is never highlighted. The pattern is the reference shape `scrubMacros` itself produces, plus an optional full stop. Applied to every English text in the shipped database (221,323 non-empty lines after `scrubMacros`), it removes 8,600 lines. It deliberately leaves alone a bracket that is followed by words on the same line (402 lines such as "(Sermon 6) on the Nativity of the Lord") and every other bracketed form (891 lines): those are spoken as today. The line stays on screen exactly as it is.
- *Who owns what, with draft L.50 (reader text, PR 33).* L.47 owns reference lines; L.50 owns the lower-case "v." and "r." at the start of a line (its `initialMark.ts` and its third parameter of `tokenizeEnglishLines`). Both edit that one function and do not overlap: the reference test is made first, on the whole line, for every passage; L.50's mark, where L.50 applies, is then skipped at the start of a line that is spoken. Until L.50 is built the bare "v." is still spoken (and, by the next rule, made once). Whichever section is built second keeps the other's rule.
- *A repeated sentence is made once.* Within one reading, two pieces with identical text (after trimming) and the same voice are generated once; the later one reuses the same samples as its own entry in the piece list, with its own words and timings. Nothing is kept from one reading to the next.

**L.47.8 Pieces.** Piece boundaries stay exactly as they are (same line, at most 130 characters, break at `.`, `!` or `?`, a full stop added where the piece ends without punctuation). Each piece is kept as its own 24 kHz mono 16-bit WAV, in passage order. Word timings are computed per piece exactly as today (the piece's real duration shared among its words by the existing estimated weights) and appended as each piece arrives; a word's `startMs` and `endMs` are absolute within the passage. Pieces are made one after another in passage order, always to the end of the passage once started.

**L.47.9 Playing without long silences.** One piece plays at a time through one audio element per piece; when a piece ends the next one starts at once. `durationMs` is the duration of all pieces made so far; `elapsedMs` is the duration of earlier pieces plus the position in the current one; the active word and the 60 ms sync timer work from `elapsedMs` as today.

*When playing may start or continue.* A new pure function `playAhead` in `src/core/tts/playAhead.ts` decides, each time a piece finishes being made. With, for this reading: `work` = seconds spent making pieces so far (reused pieces cost 0); `made` = seconds of sound those generated pieces hold; `r = work ÷ made`; `perChar = made ÷ characters of the generated pieces`; `restSound = perChar × characters of all pieces still to come`; `restWork = r × perChar × characters of the pieces still to be generated` (not the reused ones); `longest = perChar × characters of the longest piece still to be generated`; `ahead` = seconds of sound made and not yet played:

`needed = 1.2 × max(0, restWork − restSound) + min(r, 1) × longest`

Playing starts, or resumes, when every piece is made or `ahead ≥ needed`. The first term is the sound that must be in hand so that a device slower than speech reaches the end without running out, with a fifth added for error in the estimate; the second is the time the next piece can take. Where making is faster than speech (`r < 1`) the first term is zero and the reading starts as soon as the first piece or two exist; on the test machine's native figures that is about one second. Where making is slower, the wait grows with the passage: for the 34 s Introit, about 9 s at `r = 1.03` and about 58 s at `r = 2.4`, against 35 s and 82 s to make the whole passage first. These are calculations from the measured rates, not timings of the built rule.

*While waiting to start.* `status` is `loading`. Before any piece exists `statusNote` is W1; after that W2, where `{p} = min(99, floor(100 × ahead ÷ needed))`.

*If the sound runs out anyway* (the device slowed down after the reading began): the current piece is played to its end, never cut inside a word; `status` becomes `loading` with W3; `elapsedMs` stays at the end of the finished sound; playing resumes by itself when the same rule is met again, unless the listener paused meanwhile. Resuming on the same rule, not on the next single piece, is what prevents a stop after every sentence.

*While playing with pieces still being made* `statusNote` is W4; when all are made it is "Word highlights are approximate." as now. Playback rate applies to every piece. The sleep timer is unchanged. When the last piece ends and all are made, `status` becomes `paused` at the end, as today.

**L.47.10 Controls, states, failures, memory.** Pause stops the current piece and never stops the making, which always runs to the end of the passage, so resuming is immediate. Pressing pause while waiting (W1 to W3) cancels the automatic start; play then starts only when the rule is met. Rewind and forward 15 s move within the sound made so far, across pieces, clamped to `[0, durationMs]`. Stop, starting another passage, or changing voice or model cancels the making and discards all pieces (a native piece already being computed is allowed to finish and is discarded). `status` stays within `idle | loading | playing | paused`. An error after playing has begun leaves the sound already made playable, sets `statusNote` to "Kokoro audio failed: <message>", and reaching the end of that sound pauses; an error before any piece exists behaves as today. `<message>` is the engine's own text, or one of: "Invalid Kokoro waveform"; "The voice file is missing or damaged." (native `load` could not find or verify it); "The voice engine could not start: <reason>" (the runtime refused the file or ran out of memory). Each piece's object URL is revoked and its audio element released when the passage is stopped or replaced; pieces are kept while the passage is active because rewind needs them.

**L.47.11 Getting and keeping the voice file.**
- *The earlier stall at 99 %* (operator report 2026-12-24) was the save shown as a download: after the last byte arrived, the 92 MB file was cut into 353 pieces of 262,144 bytes, each sent to the native side written out as a list of decimal numbers, and on Android written out a second time for the Kotlin plugin, which reopened the file and forced it to disk for every piece. This cause was read from the code and was not timed.
- *Desktop and Android applications: the model file goes straight to the folder as it arrives.* The page reads the download as a stream and hands each full step to the store's existing write session (`model-begin`, then writes at increasing offsets, then `model-finish`), waiting for each write before reading on, so the page never holds more than one step and "received" and "saved" are the same number. `model-finish` checks the size and SHA-256 of what was written, as it does today, and that check is the check for this file; a file that fails is discarded and reported as a failed download. Only then is the engine loaded from the folder (L.47.3). The three small files and the voice file (at most 522,240 bytes) travel as they do today. A saved model file is never read back into the page on these platforms.
- *How a step travels.* Desktop: a new command `shared_model_write` whose request body is the raw step, at most 4,194,304 bytes, with headers `x-sm-generation` and `x-sm-offset`. Android: the web view does not pass request bodies to Tauri (tauri-apps/tauri issue 10573), so `model-write` stays a JSON call with a step of 1,048,576 file bytes as base64 text (standard alphabet, padded, no line breaks), which Rust hands to the plugin without decoding; the plugin forces the file to disk once, in `model-finish`, not after every step. For the 325 MB file that is 78 steps on desktop and 311 on Android.
- *Web version.* The file is downloaded into memory and checked as today. A model file is then saved first, with M5 showing its progress, and handed to the engine afterwards, so that a second 325 MB copy is never held; the reading starts when the engine is ready. If the save fails the engine is still started from memory, the voice works for this visit, and M7 is shown.
- A download or save interrupted by closing the application leaves no completion marker; the file is never used and is offered again next time.

**L.47.12 Voice models (closed set) and the larger download.** Two models are registered in `kokoroAssets.ts`; both come from `onnx-community/Kokoro-82M-v1.0-ONNX` at the pinned revision `1939ad2a8e416c0acfeecc08a694d14ef25f2231`, share the three tokenizer files and the 28 voice files byte for byte, and run on every engine of L.47.2.

| Id | Label | Model file | Bytes | SHA-256 | With one voice |
|---|---|---|---|---|---|
| `kokoro-82m-v1.0-fp32` (new) | "Kokoro-82M · English (full)" | `onnx/model.onnx` | 325,532,232 | `8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb` | 326,058,126 bytes, shown as 327 MB |
| `kokoro-82m-v1.0-q8` (existing) | "Kokoro-82M · English (compact)" (was "Kokoro-82M · English") | `onnx/model_quantized.onnx` | 92,361,116 | `fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478` | 92,887,010 bytes, shown as 93 MB |

The full file's SHA-256 was computed from the file downloaded at the pinned revision on 2026-12-24; the compact file fetched the same way matched its already pinned value.

*Which model is used.* If the listener has chosen one in the existing selector (stored under the existing key `sanctissimissa.tts.model.v1`), that one. Otherwise, decided at the first Listen of each session from what is on the device, with no network request: the full model if all its files are found; else the compact model if all its files are found; else the full model where `prefersFullModel()` is true and the compact model where it is false. This automatic choice is not stored.
- *Someone who already has the compact model* therefore keeps listening with no download, and in the desktop and Android applications still gains the native engine (4 threads, compact: 1.4 to 1.7 times faster than speech on the test machine). Under the selector, when the model in use is the compact one and `prefersFullModel()` is true, the voice controls show V1; choosing the full model there leads to the ordinary download offer for 326 MB (the tokenizer and voice files are already present and are not fetched again). The compact file is never deleted.
- *A new installation* of the desktop or Android application is offered the 327 MB download; a new visitor to the web version, which is not isolated, is offered the 93 MB one, because in a single-threaded page the full file gains a quarter in speed for three and a half times the download and memory.
- The metered-connection card states the megabytes still to fetch for the model in use, in place of the fixed 93.
- *Half precision (163 MB) is not registered.* Its output differed measurably from full precision (about 2 dB quieter; it was no faster natively and slightly faster in the page), and only listening can say whether it is acceptable. The samples are in the project files. Adding it later is one more row here by amendment.
- *With draft L.49 (shared model folder, PR 31).* L.49 governs where a model is looked for, where it is saved, the order of its cards and their wording; nothing here changes that. Both rows above belong in L.49.7's table of registered voice models, and L.49.4's selector shows them with its suffixes; L.49's `{label}` takes the labels above. Whichever of the two sections is signed second has its CHECKLIST derived against the other's signed text, and the first-listed registry row for the compact model is the same descriptor, renamed.

**L.47.13 What the listener is told (closed set, exact).** `{label}` is the model label; `{a}` and `{n}` are megabytes (bytes ÷ 1,000,000; `{a}` rounded down, `{n}` rounded up); `{p}` a whole percentage; `{place}` is "the shared mba.robin folder", "this app" or "this browser".
- M1, while the file arrives: "Downloading {label}… {a} of {n} MB".
- M2, while a finished download is checked: "Checking the download…".
- M3, while the engine starts: "Preparing the voice…".
- M4, web version only, while a saved voice is read from storage: "Loading {label} from {place}… {a} of {n} MB".
- M5, web version only, while the model file is saved: "Saving {label} to {place}… {a} of {n} MB. Keep this page open until this finishes."
- M7, web version only, a save failed: "The voice works now but could not be saved: {message}. It will have to be downloaded again next time."
- W1: "Preparing the reading…"
- W2: "Preparing the reading so it plays without pauses… {p}%"
- W3: "Catching up so the reading plays without pauses… {p}%"
- W4: "Reading… {N} of {M} words prepared"
- V1: "The full voice file ({n} MB) is faster on this device. Choose it in the list above."
There is no M6 (the earlier draft's number is retired). During M2 and M3 the bar stays full. M1 to M4 replace "Checking verified shared model assets…", "Downloading verified Kokoro assets…" and "Initializing on-device Kokoro inference…", as L.49.8 already assumes. W1 to W4 replace "Generating Kokoro audio…", "Generating Kokoro audio… N / M words" and "Kokoro audio ready. Word highlights are approximate." All are carried in the existing `statusNote`; V1 is one line in `VoiceGateCard`. No field is added to `TtsPlaybackState`.

**L.47.14 Files (closed set).** `src/core/tts/kokoroEngine.ts` (`synthesize`, `attachAudio`, `play`, `pause`, `sync`, `seekBy`, `setRate`, `releaseAudio`, `doPrepare`, `downloadFile`, `cacheBytes`, the automatic model choice, and the notes; every public method signature of `KokoroTtsController` is unchanged); `src/core/tts/kokoro.worker.ts` (L.47.6); `src/core/tts/kokoroAssets.ts` (L.47.12); `src/core/tts/wordTiming.ts` (L.47.7); `src/core/tts/meteredGate.ts` (the size comes from the model in use); new `src/core/tts/nativeKokoro.ts` and `src/core/tts/playAhead.ts`; `src/ui/tts/VoiceGateCard.tsx` (V1 and the metered card's size); `src/core/storage/sharedAssets.ts` (a streamed model write with progress); new `src-tauri/src/kokoro_native.rs`; `src-tauri/src/lib.rs` (registering it and `shared_model_write`); `src-tauri/src/shared_assets.rs` (`shared_model_write`, the base64 step on Android, and the verified-file lookup made callable by `kokoro_native.rs`); `src-tauri/Cargo.toml` (`ort` for non-Android targets and `base64`, the two new dependencies); new `src-tauri/gen/android/app/src/main/java/mba/robin/helloword/KokoroNativePlugin.kt`; `SharedAssetsPlugin.kt` in the same folder (`model-write` as base64, one forced write in `model-finish`, and a verified read-only file descriptor for `KokoroNativePlugin`); `src-tauri/gen/android/app/build.gradle.kts` (the one `implementation` line); tests `tests/ttsKaraoke.test.ts`, `tests/modelRegistry.test.ts`, new `tests/playAhead.test.ts` and `tests/sharedModelTransfer.test.ts`. Unchanged: `src/core/tts/types.ts`, `src/ui/tts/AudioMiniPlayer.tsx`, `src/ui/SectionReader.tsx`, `AndroidManifest.xml`, `vite.config.ts`, `src-tauri/tauri.conf.json`, the service worker, `scripts/deploy-web.mjs`, the folder layout.

**L.47.15 Acceptance.** A passing build proves none of the real-device items.
- *Unit.* `playAhead`: with `r` of 0.3, 1.0, 1.03 and 2.4 over the ten Introit piece lengths, the returned `needed` equals the formula, and a simulated reading that starts when the rule says never runs out when the rate holds; with the rate doubled halfway it runs out once, shows W3, and resumes once. `tokenizeEnglishLines`: "(Ex 16:6-7)", "(Ps 23:1)", "(2 Cor 3:4-9)", "(Judith 13, 22-25; 15:10)" and "(Mat. 1:10.)" on their own lines yield no words; "(Sermon 6) on the Nativity of the Lord" and an ordinary sentence keep all theirs; character positions of every other line are unchanged. Controller, with injected generator and audio ports: two identical pieces call the generator once and produce two entries; status is `playing` only after the rule is met; `durationMs` equals the sum of pieces at each step; word spans are contiguous and absolute across pieces; pause while waiting does not auto-start; seek across a piece boundary lands in the right piece at the right offset; an error on piece 3 leaves pieces 1 and 2 playable; stop releases every piece. The existing test `KokoroTtsController drives playback, seek, rate cycling, sleep timer, and stop cleanly`, which fails on master because it expects `playing` synchronously, is rewritten against the same ports. Model choice: nothing on the device gives full where `prefersFullModel()` and compact where not; compact present gives compact with V1; both present gives full; a stored choice wins. Streamed write: a file written through the new path reads back byte-identical with its pinned SHA-256, and a file with one changed byte is refused.
- *Each real build (Linux, Windows, macOS, signed Android on a physical phone, web), recorded with device, processor, cores and `T`.* On the same Introit with the model in use already on the device: seconds from Listen to first sound; `work`, `made` and `r` for the whole passage; the number and total length of silences after the first sound (required: none unless W3 was shown); that "(Ex 16:6-7)" and "(Ps 23:1)" are not heard and the antiphon is heard twice though made once; that the passage plays to its last word without a repeated or dropped sentence. Once with the full model and once with the compact one. First use: megabytes offered, that the bar and M1 advance to the end without a stall, seconds in M2 and M3, and that the saved file's SHA-256 is the pinned one; closing the application mid-download and reopening offers it again and uses nothing half-written. A device holding only the compact model: Listen works with no download, V1 is shown, and choosing the full model offers 326 MB. Desktop and Android: the application's memory before `load`, after `load` and during a reading. Android in addition: `r` again after ten minutes of continuous reading (heat), battery drop over those ten minutes, and that the system does not close the application. L.45's follow, fold, jump and cross-view behaviour and L.30's existing checks are re-run unchanged.
- *A person listens* to the same passage in the full and the compact model and says whether they differ; the answer is recorded and changes nothing by itself.

**L.47.16 Not yet proven.** (1) No part of this section has been built. The native figures come from Microsoft's ONNX Runtime called from Node on a 4-core Linux machine, not from the `ort` crate inside this application, and not on Windows, macOS or any ARM processor. (2) **Android is unproven.** No phone has been timed. Published figures for this model on phones run from about equal to speech to 1.6 times slower; four threads may land on a phone's slow cores; heat may slow a long reading; 325 MB mapped into memory may be refused on a small or 32-bit phone, in which case the reading fails with the message of L.47.10 and the compact model remains selectable. What the application does if a phone is slower than speech is already defined and needs no further decision: the rule of L.47.9 makes the listener wait, with W2, and then plays without pauses. Android may not be described to anyone as fast until `r` below 1 is recorded on a real phone; if the phone measures slower than speech with both models, that is reported to the operator before release rather than tuned around. (3) Whether memory-mapping a file from the picked folder works on the tested phone; the direct-buffer path of L.47.3 is the defined alternative. (4) The speed of 311 base64 steps on a phone. (5) The `ort` crate's build on the three desktop runners, the size it adds, and its documented minimum of macOS 13.4. (6) Raw request bodies on desktop and raw responses on all platforms are documented Tauri 2 behaviour and have not been built here. (7) Whether a browser tab can hold the full model (about 325 MB twice over while the engine starts); this matters only if the site is later isolated or the listener chooses the full model on the web. (8) The waits quoted in L.47.9 are arithmetic. (9) That the two files sound the same has been checked by machine only. (10) The count of 8,600 reference lines is from the shipped database of v3.27.68439.

### L.48 — One hold list for wrong sources, honoured by the Studio and the per-work pipeline; the Studio loads acquired files and shows what the text is; affected packages are rebuilt clean (SM-RIGHT-TEXT-20261224)
**Metadata:** operator Robin; 2026-12-24 Toronto; target master; baseline 7403160; scope `tools/pd-ingestor/lib.mjs`, `tools/pd-ingestor/lib.d.mts`, `tools/pd-ingestor/server.mjs`, `tools/pd-ingestor/index.html`, `tools/pd-ingestor/README.md`, `scripts/library/triple_ingest.py`, one new record `services/bookstore/acquisition/source-holds.json`, and rebuilt packages under `services/bookstore/acquisition/processed/`; read-only over `services/bookstore/acquisition/triple-source-register.json` and the files it lists; supplements L.33, L.33.1, L.35, L.41 and L.42. Changes no acquired file, no catalogue, no service and no customer app; deletes nothing. Status: PROPOSED, revision 2 (2026-12-24, after every rule below was tried on all 296 register rows, all 59 committed packages and live fetches; the trial found seven faults in revision 1, listed at the end), awaiting operator signoff under the amendment-sequence gate; no checklist row and no code exist for it.
**Operator report (2026-12-24, verbatim):** "it retrieves the wrong content in the firstplace".
**Observed (2026-12-24 at baseline, all 68 catalogue works run through the Studio's own Fetch):** selecting a work puts the first catalogue link (`catalogue.seed.json` `sourceUrls[0]`) in the address box. 26 works fetch a text, all from Project Gutenberg. 42 do not: 21 return an index or contents page, 20 name a host outside the allowlist (7 of them the project's own website), 1 returns HTTP 403. For C005 and C053 only the first of two volumes is fetched. Fetch never reads the files already acquired under `services/bookstore/acquisition/inbox/` and listed in the register with their SHA-256; for all 24 comparable works the fetched bytes differ from the acquired bytes. The Studio shows nothing of what a loaded text says it is, so a wrong book, a later copyrighted edition (C043, C065), or saved web pages (C064) stage exactly like the right text. Full findings: `wrong-content-check-2026-12-24.md` in the project files.
**Decision — the acquired, hash-checked file is the source; the web address is a fallback; the operator sees what the text is before staging.**
**1. Source holds (new record).** `services/bookstore/acquisition/source-holds.json` is `{ "schemaVersion": 1, "holds": [ { "catalogueId", "repositoryPath", "reason", "recordedAt", "evidence" } ] }`. `repositoryPath` is a register `repositoryPath`, or `null` meaning every file of that work. A held file is never deleted, moved or edited; the hold stops both the Studio (points 2 to 5) and the per-work pipeline (point 8) from using it. Initial content, all with `recordedAt: "2026-12-24"` and `evidence: "wrong-content-check-2026-12-24"`. Whole-work holds (`repositoryPath: null`): C043 `"Project Gutenberg 5657 is a copyrighted 2002 edition"`; C065 `"folder holds a copyrighted 2026 translation, a 1948 copyrighted translation and software files"`; C064 `"saved web pages with site menus and a site copyright notice"`; C067 `"registered file is an index of archive pieces; the complete crawl (29 pieces, 2,682 web pages) is present but no text file is registered from it"`. Two file holds: C006, `services/bookstore/acquisition/inbox/C006/helives-b55ba6108b91/first-clement-keith.md`, `"Ante-Nicene Fathers volume 9 translation; the catalogue names volume 1"` (the other C006 file is recorded `verified: false` in the register, so C006 has no usable source until the operator chooses one); and C053, `services/bookstore/acquisition/inbox/C053/pg-33596/33596.txt`, `"the complete compilation (Project Gutenberg 33596, 95,029 words): it repeats the catalogued novenas text and contains the whole of C054"`. C053's other file, Project Gutenberg 33671 (22,629 words), carries the catalogued title and author and stays usable, so C053 is rebuilt from it alone. (Revision 1 held all of C053 as "two different books"; the trial showed the larger file contains the smaller and all of C054's file.) **C031 is deliberately not held:** its one registered file is Project Gutenberg 1653 (Benham), the edition the catalogue names, and passes its checksum; the defect is that its package was built from different bytes (341,121, not the registered 359,002), which the rebuild in point 10 corrects. **Unregistered files** in the same folders (for example the E. Allison Peers copies `alternate-original.txt` beside C035, C037 and C038) are never listed or loaded, because both readers take files only from register rows. Holds are added or removed only by an operator decision recorded in the same change.
**2. `listAcquiredSources(repoRoot, catalogueId)`** (new export of `lib.mjs`, declared in `lib.d.mts`): returns `{ registerRead, holdsRead, files }`; each read state is `'ok'`, `'missing'` or `'unreadable'`. `files` has one entry per register `sources[]` row of that work, in register order: `{ repositoryPath, bytes, sha256, sourceUrl, retrievedUrl, eligible, reason }`. `reason` is the first that applies, from the closed set: `held` (a hold names the work or the path; the hold's `reason` text is carried as `holdReason`), `unverified` (the register row has `verified: false`, the same rows the per-work pipeline already skips: licence files, READMEs, metadata and archives), `not-text` (register `format` is present and not `text`, or the path does not end in `.txt` or `.md`), `missing-file` (path does not resolve to a regular file inside `services/bookstore/acquisition/`), `hash-mismatch` (SHA-256 of the file bytes differs from the register `sha256`), otherwise `null` with `eligible: true`. The result also carries `workHold` (the whole-work hold's `reason`, or `null`) and `eligibleBytes` (sum of `bytes` over eligible files). Measured on the register at this baseline: 296 rows give 248 usable, 28 `unverified`, 20 `held`; 57 works have at least one usable file. The root is `acquisition/` and not `acquisition/inbox/` because the registered files of C032 and C052 are under `acquisition/outbox/`. When `holdsRead` is not `'ok'` every file is ineligible with reason `holds-unreadable`: the Studio fails closed.
**3. `loadAcquiredText(repoRoot, catalogueId, repositoryPaths)`** (new export): accepts only paths that `listAcquiredSources` reports eligible for that work, else throws `Not an eligible acquired source: <path>`. Reads them in register order and decodes each as UTF-8 through `assertPlainText` (L.41). **Each file is cleaned on its own:** `stripPublicDomainBoilerplate` runs once per file, never on joined text, because it cuts at the first Gutenberg end marker (tried on C005: cleaning the joined text keeps 231,202 words, volume I only; cleaning each volume keeps 231,202 + 243,914 = 475,116). Returns `{ text, cleanedText, sha256, byteLength, words, files: [{ repositoryPath, sha256, bytes, words }] }`: `text` is the raw files joined with exactly two newlines and `sha256`/`byteLength` are of it; `cleanedText` is the cleaned files joined with exactly two newlines; each file's `words` is its **source words**: over the lines of its cleaned text, each line trimmed and one leading `#`, `##` or `###` with its following whitespace removed, the count of whitespace-separated tokens; the top-level `words` is their sum. When `byteLength` exceeds the existing 12 MB limit it throws `Selected files total <n> bytes; the Studio stages at most 12582912. Select fewer volumes; whole multi-volume works belong to the per-work pipeline (L.33).` `transformTextToEdition` gains `opts.cleanedText`: when given, it is used as the cleaned text and `stripPublicDomainBoilerplate` is not run on `rawText`.
**4. Routes.** `GET /api/acquired?catalogueId=<id>` returns `listAcquiredSources`. `POST /api/load-acquired` with `{ catalogueId, repositoryPaths }` returns `loadAcquiredText` plus `identity` and `warnings` (points 6 and 7). `POST /api/fetch-pd` now requires `catalogueId` beside `url` (400 `catalogueId is required` without it), applies the hold rules of point 12 before and after fetching, and additionally returns `identity` and `warnings`. `POST /api/ingest` takes its text in one of two ways. With `acquired: { repositoryPaths }` the server ignores any `rawText` in the body, calls `loadAcquiredText` itself for the work, transforms with `cleanedText`, stores `text` as `source.txt`, and records `acquiredFiles` (the `files` array, with each file's `words`) and `sourceUrl: null` in `review.json`; the browser never supplies the bytes of an acquired file. With `rawText` (fetched, pasted or uploaded text) it behaves as today after passing the hold rules of point 12. In both ways, for a non-dry run, it requires `identityConfirmed === true`, and `warningsAcknowledged === true` when the server's own `findForeignMaterial` is non-empty; otherwise it answers 400 with `Confirm the text identity before staging` or `Acknowledge the warnings before staging`. For acquired files the response and `review.json` also carry `stagedWords` and the request fails with 500 `Staged words <a> differ from source words <b>` when it is not equal to `words`. **Staged words:** over the edition's sections in order, the tokens of the section title unless the title is `Opening`, ends in ` (cont.)`, or equals the text of the section's only block (the three cases in which the transform itself supplied or repeated the title), then the tokens of every block text. Tried on all 260 register text files under 12 MB, one at a time: staged words equal source words, token for token and in order, in 260 of 260. (Counting block texts alone does not work: headings become section titles, and only 28 of 260 files then agree.)
**5. UI: acquired files first.** On selecting a work the Studio calls `/api/acquired` and shows, above the address box, the heading `Acquired files (<eligible> of <total> usable)` and one row per file: a checkbox (ticked by default when eligible, disabled when not), the path below `inbox/`, the size, and for ineligible files the fixed text `Not used: held — <holdReason>`, `Not used: not a text file`, `Not used: file missing`, `Not used: does not match its recorded checksum` or `Not used: hold record unreadable`. The fixed texts also include `Not used: marked unverified in the register`. A `Load acquired text` button loads the ticked files; it is disabled when none is ticked. A work with no register row shows `Nothing acquired for this work.` When `eligibleBytes` exceeds 12582912 (today only C061: 15 volumes, 16,095,300 bytes, 2,541,961 words) no file is ticked by default and the line `These files total <n> bytes, more than the Studio stages at once (12582912). The whole work is built by the per-work pipeline; tick single volumes to inspect them here.` is shown. **Held work:** when `workHold` is set the Studio shows `Held: <reason>` in place of the file list's button, and the address box, Fetch, the paste box, the upload control, `Load acquired text` and Stage are all disabled for that work. **Address box:** it is never filled automatically, neither from the catalogue nor from the register. Beneath it, `Recorded addresses` lists each distinct register `retrievedUrl` and `sourceUrl` of the work's non-held rows: one that passes `assertSafePublicDomainUrl` has a `Use this address` control that copies it into the box; one that does not is shown as plain text followed by `(recorded for reference; the Studio does not fetch from <host>)`. Addresses of held rows are not listed. Measured at this baseline: 14 recorded addresses pass the check and 519 do not (517 on github.com or raw.githubusercontent.com, where the copies were taken); for C005 both recorded addresses are on raw.githubusercontent.com, so its box stays empty, both are shown as reference text, and its two acquired volumes are the source. No host is added to the allowlist. Catalogue `sourceUrls` are listed beneath as plain links under the label `Catalogue leads (pages to read, not download addresses)`.
**6. `describeSourceText(parts)`** (new export): `parts` is an array of raw texts, one per file (one element for fetched, pasted or uploaded text); each is cleaned on its own with `stripPublicDomainBoilerplate`. Returns `{ firstLines, words, language, englishHits, latinHits, parts }`. `firstLines` is the first 12 non-blank lines of the first part, each cut to 160 characters. `parts` has one entry per file: `{ words, firstLine }` (its source words as defined in point 3 and its first non-blank line cut to 160 characters), so every volume is visible with its own size and a missing or duplicated volume shows. `words` is the sum. The language counts run over the cleaned parts joined in order. Over the first 20,000 lower-cased tokens with leading and trailing non-letters removed, `englishHits` counts members of {the, and, of, to, that, is, he, was, for, with, his, not, which, it} and `latinHits` counts members of {et, non, est, ad, qui, ut, cum, quod, sed, de, quae, per, ex, enim}. `language` is `English` when `englishHits > 2 * latinHits`, `Latin` when `latinHits > 2 * englishHits`, otherwise `Mixed or unknown`. The UI shows a two-column panel titled `Is this the right text?`: left `Catalogue says` (title, author, and the register `rights` and `sourceCompleteness` verbatim); right `The text says` (`firstLines`, `<words> words in <n> file(s)`, `Language: <language>`, and when there is more than one file a numbered list `<i>. <words> words: <firstLine>`). The Studio draws no conclusion of its own. A checkbox `I compared this text with the catalogue entry` is unticked whenever the text changes and must be ticked before Stage is enabled; it is sent as `identityConfirmed`.
**7. `findForeignMaterial(parts)`** (new export): takes the same per-file array and never alters it (source bytes stay exact, L.35). Each kind is tested per file on the stated form of that file, raw or cleaned. Returns an array of `{ kind, count, firstLine, file }`, one per kind that matches, in this order, from the closed set. On the **raw** file, because these notices sit outside the Gutenberg markers: `copyright-notice` (case-insensitive `COPYRIGHTED Project Gutenberg`; or `copyright` or `©` or `(c)` followed within 20 characters by a year from 1931 to 2099; or `all rights reserved` on a line that has no year from 1400 to 1930); `licence-text` (case-insensitive `creative commons`, `CC BY`, `MIT License`, `Permission is hereby granted`); `scanner-notice` (case-insensitive, any run of whitespace between words: `Digitized by Google`, `This is a digital copy of a book`, `books discoverable online`, `Google Book Search`). On the **cleaned** file, because Gutenberg's own header and footer contain bare web addresses: `front-matter` (line 1 is `---` and another `---` line occurs within the first 60 lines); `link-list` (any `file:///`, or three or more lines consisting only of an optional `<digits>.` and one web address); `site-navigation` (case-insensitive `Medieval Sourcebook`, `Liturgia Latina Index`, or two or more lines containing `Home`, `Index`, `Search` or `Back to` followed by `|`, `»` or `›`); `starts-mid-sentence` (after removing a front-matter block, take the first 12 paragraphs, a paragraph being text between blank lines; in the first of them longer than 200 characters, ignoring one leading `[...]` group of at most 40 characters, the first letter is lower-case; `count` 1). `count` is the number of matching lines over all files, `file` the 1-based index of the first file that matches and `firstLine` the 1-based line in it. Tried on the 248 usable files: `front-matter` C007 to C016 (57 files); `link-list` C033, C034, C039, C041, C044 and C025; `scanner-notice` C042, C056, C058, C059 and 14 of the 15 C061 volumes (revision 1's wording caught 6, because the scans put two spaces between words); `copyright-notice` C042; `site-navigation` C060; `starts-mid-sentence` C037 and five C022 chapter files (revision 1's wording missed C037 and flagged two scans for stray marks). Among held files the rules raise `copyright-notice` on C043 (line 11) and on C065's 1948 text, and `site-navigation` on all seven C064 files. The UI lists each as `Warning: <label> — <count> line(s), first at line <firstLine>` with labels `Front matter`, `Copyright notice dated 1931 or later`, `Licence text`, `List of links`, `Scanner notice`, `Website navigation`, `Starts mid-sentence`. Warnings never block loading or preview. When any is present a second checkbox `I read the warnings and this text is still the one to stage` must be ticked before Stage is enabled; it is sent as `warningsAcknowledged`.
**8. The per-work pipeline honours the same holds (`scripts/library/triple_ingest.py`).** At start, both phases read `<manifest parent>/source-holds.json`; when it is missing or does not parse the script prints `source-holds.json missing or unreadable; refusing to run` and exits with status 2 before touching any package. In `stage()`: a work under a whole-work hold is not built and returns nothing; the main loop prints `<id> held: <reason> (not staged)`. A register source row whose `repositoryPath` is under a file hold is left out of `verified`, exactly as a row with `verified: false` is today. A row whose `format` is present and is neither `text` nor `sample-json` is also left out and the script prints `<id> <file name>: format <format> is not read by this pipeline`, so an archive or index can never be stored as reader text. Tried on C067: its one row (`format: split-tar.gz`, an index of the 29 archive pieces) is refused by the Studio as held and is skipped by the pipeline, which builds nothing for C067. In the embed phase a work under a whole-work hold is skipped. For every work under a whole-work hold the script writes `processed/<id>/HELD.json` = `{ "catalogueId", "reason", "recordedAt" }` and leaves any existing package files where they are; when a hold is removed the next run deletes only that `HELD.json`. The inventory row of a held work carries `"publication": "hold/source-held"` and `"holdReason"` instead of `"hold/internal-preparation"`. `loadIngestionState` (L.42) reports `held: <reason>` for a work whose directory has `HELD.json`, treats its package as absent in every total, and the Studio row shows the single chip `Held: <reason>` in place of the four form chips.
**9. Reader text excludes foreign paragraphs; source bytes stay exact.** `sources.raw_bytes` is unchanged: every byte of every file is still stored. Only the reader blocks change. `clean_window` additionally starts after a leading front-matter block (first line `---`, closing `---` line within the first 60 lines). In `text_source`, a paragraph is not turned into a reader block when every non-blank line of it contains `file:///` or consists only of an optional `<digits>.` and one web address. The manifest gains `readerExclusions: { "frontMatterBlocks": <0 or 1 per source, summed>, "linkParagraphs": <n> }`. A register source row may carry `language`, `"en"` (the default when absent) or `"la"`; for `"la"` the paragraph text is stored in the `latin` column and the `english` column is left empty. No other text is removed by rule: scanner notices, advertisements, site menus and a missing opening are source defects, corrected only by registering a better source.
**10. Rebuild.** `SCRIPT_VERSION` becomes `"1.1.0"`. Because the package identity includes it, the next stage run rebuilds every non-held work from its registered, checksum-verified files; each previous package is kept beside the new one under its existing archive name, as the script already does, and nothing is erased. Expected effect on the 18 packages found contaminated: C007 to C016 lose their front matter; C033, C034, C039, C041 and C044 lose their link lists; C006 is not rebuilt (no usable source), C043 and C065 are held, and C053 is rebuilt from Project Gutenberg 33671 alone; C037 (opening missing) and C042 (scanner notice and advertisements) are rebuilt unchanged in those respects and stay listed as needing a better source. C031 is rebuilt from the registered 359,002-byte file. The 936 existing vectors (C004, C052) belong to the previous packages and are regenerated by the embed phase. **Snapshot phase (new, because no script in the repository writes the committed snapshots today):** `--phase snapshot` is added to `triple_ingest.py`. For each selected, non-held work with `processed/<id>/book.sqlite` and `manifest.json`: compute the SQLite SHA-256; if `processed/<id>/snapshots/<that sha>/manifest.json` already exists, do nothing; otherwise compress the database with the `zstd` command-line program at level 19 (if `zstd` is not installed, print `zstd not found; refusing to snapshot` and exit 2; every machine that snapshots or restores needs it, and the cloud container used for this trial does not have it), verify by decompressing that the SHA-256 and byte length match, then write into `processed/<id>/snapshots/<that sha>/` either `book.sqlite.zst` when the compressed file is at most 3,000,000 bytes, or `book.sqlite.zst.part000`, `.part001`, and so on, of exactly 3,000,000 bytes each with a shorter last part. `manifest.json` there is the work's manifest plus `archive`: `format: "zstd"`, `bytes`, `sha256` (of the whole compressed stream), `rawSha256` (the SQLite SHA-256), and either `repositoryPath` or `parts` (`filename`, `bytes`, `sha256` each) with `reconstruction: "Concatenate ordered parts byte-for-byte, verify compressed SHA256, then zstd decompress; verify raw SQLite SHA256 and byte length."`, matching the layout of the snapshots already committed. Older snapshot directories are kept. After the last work it rewrites `services/bookstore/acquisition/triple-ingest-receipt.json` from the newest valid snapshot manifest of every work, keeping the receipt's existing top-level keys.
**11. Embedding in resumable batches on whichever machine is free.** The embed phase is already resumable: each batch of at most 8 inputs is committed with its receipt before the next starts, and a rerun selects only inputs without a vector, so stopping at any moment loses at most one batch. What is added is the hand-over between machines. `--phase restore`: for each selected, non-held work whose `processed/<id>/book.sqlite` is absent, find the newest valid snapshot (same validity rule as L.42), concatenate its parts in order, verify the compressed SHA-256, decompress with `zstd`, verify the SQLite SHA-256 and byte length, and write `book.sqlite` and `manifest.json`; an existing `book.sqlite` is never overwritten. A session on any machine is then: `restore` for chosen `--ids`, `embed` with a `--budget`, `snapshot`, commit and push the new snapshot directories. The next session, on the same or another machine, starts from that commit. A work is embedded by one machine at a time; the operator or the coordinating session assigns `--ids`, and two sessions never receive the same ID. Every machine must present a runtime receipt that passes the existing `verify_runtime` identity check (same model file SHA-256, quantization, pooling, 512 dimensions), so vectors from different machines belong to one policy. No vector is ever copied between packages. The restore rule was tried on the newest snapshot of all 59 committed packages (56 in parts, 3 single files named by `repositoryPath`): every one reassembled to its recorded compressed SHA-256 and decompressed to its recorded SQLite SHA-256.
**12. A held source cannot come in by another door (`matchHeldText`, new export, and the checks that use it).** A hold names a file, but the same text can be fetched from its address, pasted or uploaded; revision 1 stopped only the acquired-file door. Three checks, all on the server. **(a) Held work.** For a work under a whole-work hold, `/api/fetch-pd`, `/api/load-acquired` and `/api/ingest` (dry run included) answer 409 `Work <id> is held: <reason>`. A replacement edition enters only by an operator decision that registers its file and removes or narrows the hold (point 1). **(b) Held address.** `/api/fetch-pd`, for any work, answers 409 `This address is the held source <path>: <reason>` when the requested address, or the address finally fetched after redirects, is a held address: equal, after `URL` normalisation, to the `sourceUrl`, `retrievedUrl`, `primarySourceUrl` or `resolvedUrl` of a register row that is held (by its work or by its path), or naming on a Project Gutenberg host the same ebook number as such a row, the number being the first run of digits in the path after `/ebooks/`, `/files/` or `/cache/epub/`. **(c) Held text.** `matchHeldText(repoRoot, text)` returns `{ heldPath, reason }` or `null`. Normal form of a text: `stripPublicDomainBoilerplate` (the raw text when that throws), lower-cased, every run of characters that are not Unicode letters or digits replaced by one space, trimmed. Windows of a text: when its normal form has fewer than 400 words, the whole normal form as one window; otherwise the five runs of 40 consecutive words starting at word `floor(n * p)` for `p` = 0.1, 0.3, 0.5, 0.7, 0.9. The text *resembles* a register file when its single window equals the file's normal form, or at least 3 of its 5 windows occur in the file's normal form. `matchHeldText` returns the first held `.txt` or `.md` register file, in register order, that the text resembles, unless the text also resembles a usable file (eligible under point 2) of any work, in which case it returns `null`: a registered good text is never refused for overlapping a held one. `/api/fetch-pd` (on the fetched text) and `/api/ingest` with `rawText` answer 409 `This text is the held file <path>: <reason>` when it returns a match. Acquired files are not passed through `matchHeldText`: they are admitted by path and checksum under point 2. Limit, stated plainly: an excerpt shorter than 400 words, or a text altered in most of its sentences, is not recognised; the identity panel and the two checkboxes of points 6 and 7 remain the operator's check for those. Tried on real files: Project Gutenberg 5657 fetched live in four address forms (`/ebooks/5657.txt.utf-8`, `/cache/epub/5657/pg5657.txt`, `/files/5657/5657-0.txt`, `/files/5657/5657.txt`; 60,104 to 80,287 bytes) is recognised 5 of 5 each time, and so is the middle 30 per cent of each pasted alone; the 1895 Revell scan and Project Gutenberg 13871 of the same work, the proposed replacements, are not; of the 13 held text files, 12 are recognised as themselves and the thirteenth (under 400 words) by equality; of the 254 non-held text files only C054's file and C053's Project Gutenberg 33671 resemble a held file (the C053 compilation) and both are let through by the usable-file rule.
**Not changed by this section:** which edition replaces a wrong source is a separate operator decision per work, recorded by adding register rows and removing holds. The Studio's transform stays English-only and single-text at 12 MB (L.35.3, L.42).
**Acceptance:** for all 68 works, selecting the work prefills no catalogue page address; every register file is listed with the correct usable or not-used state; the address box is empty on selecting any work; C043, C064, C065 and C067 show `Held: <reason>` with every load, fetch, paste, upload and stage control disabled, and C006 lists no usable file; C053 lists Project Gutenberg 33671 usable and 33596 held; the row counts equal 248 usable, 28 unverified and 20 held. **Per-volume check, so a lost volume fails:** for every work with more than one usable file, `load-acquired` returns one `files` entry per ticked file, each entry's `words` equals the source words of that file cleaned on its own, and staging returns `stagedWords` equal to their sum: C005 231,202 + 243,914 = 475,116; C007 9 files 56,552; C014 21 files 668,933; C015 10 files 444,739; C016 11 files 532,654; C022 86 files 112,823; C060 45 files 53,847; C061 loading all 15 volumes answers the 12 MB message, and each of its volumes loaded alone returns its own count (176,835; 165,205; 203,382; 130,776; 176,944; 223,588; 120,191; 227,496; 144,420; 165,171; 180,182; 183,979; 162,395; 146,747; 134,642; together 2,541,953). C053 loads one file, 22,629 words. Every one of the 248 usable files loads with a checksum equal to the register's and stages with `stagedWords` equal to its source words. **Held-source checks:** `fetch-pd` without `catalogueId` answers 400; `fetch-pd`, `load-acquired` and `ingest` for C043 answer 409 `Work C043 is held`; with another work selected, `fetch-pd` of each of the four Project Gutenberg 5657 address forms answers 409 as a held address, and `ingest` of that text pasted as `rawText`, whole or its middle 30 per cent, answers 409 as a held file; `ingest` of the C054 text as `rawText` is not refused; `findForeignMaterial` on the C043 file read directly in a test raises `copyright-notice`; every C007 to C016 file raises `front-matter`; the C033 file raises `link-list` and no Project Gutenberg file of C017 to C020 does; 14 C061 volumes raise `scanner-notice`; C037 raises `starts-mid-sentence` and C004 does not; Stage answers 400 without `identityConfirmed`; `git status` shows no change under `services/bookstore/acquisition/inbox/` after the run. Pipeline: with `source-holds.json` removed the script exits 2 and changes nothing; a stage run builds no package for C043, C064, C065, C067 or C006 and writes `HELD.json` for the four whole-work holds; C053's package has exactly one source row, 152,159 bytes; C005's package has two source rows whose SHA-256 values are the register's two; in every rebuilt package the first reader block of C007 to C016 is not front matter, no reader block of any work contains `file:///`, every `sources.sha256` equals a register `sha256` of that work, the C031 source row is 359,002 bytes, and `PRAGMA quick_check` and `foreign_key_check` pass; the Studio header counts held works as without a package.
**Faults in revision 1 found by trying it on the real files (2026-12-24), each corrected above:** (1) joined files were cleaned as one text, so C005 kept 231,202 of 475,116 words (the whole second volume lost) and a joined C053 kept 22,629 of 117,658, and the acceptance text could not see it; (2) a held work could still be fetched from its recorded address, which the address box filled in, or pasted, and then staged; (3) register rows marked `verified: false` (28 rows: licences, READMEs, metadata, archives) were offered as text; (4) the files of C032 and C052 lie under `outbox/` and were reported missing; (5) the warning rules misfired: `link-list` on 18 Project Gutenberg works because of Gutenberg's own footer, `scanner-notice` missed 8 of 14 C061 volumes, `starts-mid-sentence` missed C037, `copyright-notice` fired on a 1914 notice (C028); (6) C053 was held whole although one of its two files is the catalogued book; (7) the browser, not the server, supplied the bytes that were staged for an acquired file.

### L.49 — Voice and search models are looked for in the shared mba.robin folder first, and downloads go there (SM-SHARED-MODELS-FIRST-20261224)
**Metadata:** owner/operator Robin; drafted 2026-12-24 Toronto; canonical repository rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05, master at 369b725. **Status: DRAFT, awaiting operator signoff. Until DOCS/ARCHITECTURE-SIGNOFF.md records it, no CHECKLIST task and no code may cite this section.** Numbered L.49 because L.46, L.47 and L.48 are held by open drafts. Operator request 2026-12-24 (typing corrected): "remember that the embedding model for retrieval and the TTS model first check the shared device folder, mba.robin on Android, and if models of that type are present, offer to choose or download another; and downloading similarly downloads into the shared folder." The rule itself is already written: Admin-Manual `DOCS/TOOLING_CONVENTIONS/shared-model-registry.md` (organization-wide), `DOCS/STORAGE-NAMESPACE.md`, and L.30.2, L.31, L.32.2 and L.33.1 above. None of those four sections has an entry in DOCS/ARCHITECTURE-SIGNOFF.md, their code is on master, and they leave open the points this section closes: the exact folder on Android, what the listener sees and in which order, what happens to a copy already inside the app, a lost permission, a damaged copy, a browser that forgets its permission, and the search model. L.49 restates everything it relies on, so signing L.49 does not depend on those sections; where they differ from L.49, L.49 governs. This section changes model discovery, acquisition, storage and the wording around them only. No change to synthesis, voices, playback (L.45, L.47), the corpus transport (L.46), search results, commerce or any liturgical text.

**L.49.0 Observed state (master 369b725).**
- *Voice (Kokoro-82M, English).* `src/core/tts/kokoroEngine.ts` `doPrepare` already looks up each pinned file by SHA-256 and byte count in the shared store before any network request (`SharedAssetStore.getModelBytes`), downloads only missing files from `huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX` at revision `1939ad2a8e416c0acfeecc08a694d14ef25f2231`, and publishes verified bytes into the shared store (`putModelBytes`). Linux, Windows and macOS use a real `mba.robin` directory beside the application's data directory (`src-tauri/src/shared_assets.rs`). Android uses a folder the listener picks through the system folder picker (`SharedAssetsPlugin.kt`); any folder named `mba.robin` anywhere is accepted, the picker opens wherever Android last left it, and nothing tells the listener where the folder should be. Until a folder is picked the app can see only its private storage. The web version uses a picked folder on browsers that have a folder picker and the browser's own storage otherwise.
- *Defects found in that state.* (1) A model downloaded into private storage is never copied to the shared folder after the listener later picks it, so the next app downloads it again. (2) In a browser, a remembered folder whose permission the browser has reset to "ask" is treated as absent, and the app goes to browser storage without saying so. (3) On Android, a folder that was deleted, renamed or un-granted produces a raw error string. (4) The wording names "Kokoro assets", "SAF" modes and "origin", which a listener cannot act on.
- *Search.* The app has **no search model today**. Search by similarity uses `src/core/vector/embed.ts`, a fixed arithmetic method (hashed three-letter groups, 128 numbers) built into the app, over the vectors of the same kind that ship inside `missal.db`; nothing is downloaded and nothing is stored. Separately, the catalogue's books are being given vectors made with `Qwen3-Embedding-0.6B` (`scripts/library/cpu_embedder.py`, `scripts/library/triple_ingest.py`; 512 numbers per passage, policy string `qwen3-embedding-0.6b-q8_0:last:plain:prefix512:l2:f32le:v1` stored in each package's `embeddings.model_policy` and `meta`). Those vectors are only useful in the app if the reader's search words are turned into numbers by the same model on the device. **Nothing in this document designs that.** L.33.1 states the intention in one sentence (a "future" native query embedder through the existing llama.cpp bridge, 64-bit only, "no new app build now", app integration kept "distinct") and fixes how the numbers must be made; it names no command, no screen, no file, and no way for the app to read a book package's vectors. `src-tauri/src/inference.rs` has commands for chat only and none that returns a vector. ROADMAP.md places the two features that would use book vectors, the exegetical workbook (item 3) and the source-grounded chatbot (item 4), after the release. So whether search by meaning over the books belongs to the Lite release is an operator decision that has not been made, and L.49 does not make it or design the feature.
- *Can the shipped platforms run that model.* From the build configuration, not from measurement: the native engine (`llama-cpp-2`, feature `native-inference` in `src-tauri/Cargo.toml`) is compiled only for 64-bit targets other than Windows. That gives Linux, macOS and 64-bit Android (arm64-v8a, x86_64) an engine that could be extended to produce vectors; Windows, 32-bit Android (armeabi-v7a, x86) and the web version have none. The file is 639,150,592 bytes and has to be held in memory while in use, in addition to the 197 MB corpus (L.46.1); no measurement of memory or speed on any phone exists, and L.33.1 itself forbids calling Android accepted without one. Kokoro's 92 MB is the largest model any shipped build has actually run on a phone.
- *Other stores.* The Companion's chat models use a second store (`src-tauri/src/model_store.rs`) that is private on Android; the Companion is outside the Lite release and is not changed here.

**L.49.1 The rule — plain words.** For every model the app can run: (1) look in the shared `mba.robin` folder first; (2) if a usable model of that kind is there, use it without downloading, and where there is more than one usable model let the listener choose among them or download another; (3) if none is there, offer the download, and put the downloaded files in the shared folder so the next app finds them; (4) the app-private store is used only when the listener says so, or where no shared folder can exist. "Usable" always means: this app has an engine for it and every one of its files passed L.49.6. A file's name or location never makes it usable.

**L.49.2 Where the shared folder is (closed set).** Layout inside the folder is the organization layout, unchanged: `models/sha256/<64 lowercase hex>/<file name>`, beside it `meta.json` = `{"bytes":<n>,"fileName":"<name>","completeAt":<epoch ms>}` and a marker file `.complete` written last; `models/hf/<owner>__<repo>.json` = `{"repo":"owner/repo","files":{"<path>":{"sha256":"…","bytes":<n>}}}`; `models/staging/` and `locks/` for writers.

| Platform | Shared folder | How the app gets access |
|---|---|---|
| Linux | `~/.local/share/mba.robin` (the parent of the app's data directory, plus `mba.robin`) | none needed |
| Windows | `%LOCALAPPDATA%\mba.robin`; `%APPDATA%\mba.robin` is read as an older location and never written | none needed |
| macOS | `~/Library/Application Support/mba.robin` | none needed |
| Android | **`Documents/mba.robin` on the device's internal shared storage** (shown in the Files app as Internal storage › Documents › mba.robin). A folder named `mba.robin` picked anywhere else (for example on an SD card) is still accepted, because folders picked before this section must keep working. | once per app: the listener picks the folder in the system folder picker and the app keeps that permission (L.49.3) |
| Web, browser with a folder picker (`showDirectoryPicker` present) | a folder named `mba.robin` that the listener picks on the computer | picked once; the browser may ask again later (L.49.5) |
| Web, any other browser | none. The browser's own storage for this site, which no other app or site can read | not applicable |

The Android location is new in this section; the organization convention says only "shared selected mba.robin directory". Once L.49 is signed the same line is to be added to the Admin-Manual convention so sibling apps open the same place. That is a separate change in the Admin-Manual repository and is not part of this section's code.

**L.49.3 Android access rules (checked against Android and Google Play documentation, 2026-12-24).**
- The app's Android manifest stays exactly as it is: `android.permission.INTERNET` only. No storage permission is added.
- "All files access" (`MANAGE_EXTERNAL_STORAGE`) is not used. Google Play permits it only for file managers, backup and restore, anti-virus and document-management apps, behind a declaration form; a missal does not qualify, and requesting it risks rejection. The media permissions (`READ_EXTERNAL_STORAGE`, `READ_MEDIA_*`) do not give one app another app's non-media files on Android 11 and later, so they would not work either.
- The only way that works and that Play accepts without a declaration is the one already built: the system folder picker (`ACTION_OPEN_DOCUMENT_TREE`) with a kept ("persistable") read and write permission on the one picked folder. Model files are data, not program code, so Play's rule against downloading executable code does not apply.
- Android 11 and later refuse a pick of the storage root, the `Download` folder itself, and `Android/data` or `Android/obb`. `Documents/mba.robin` is a sub-folder and is allowed. This is why the folder is not placed in `Download` or at the root.
- A permission belongs to one app. Every app in the family asks once for itself; one app's permission never carries over to another. The permission survives restarts and app updates. It ends when the app is uninstalled, its data is cleared, or the folder is deleted or renamed.
- `SharedAssetsPlugin.kt`, operation `choose`: on Android 8.0 (API 26) and later the picker intent carries `DocumentsContract.EXTRA_INITIAL_URI` = the document URI of `primary:Documents/mba.robin` under authority `com.android.externalstorage.documents`, so the picker opens on that folder when it exists and on the nearest existing parent otherwise. On Android 7 (API 24, 25) the extra is not set. Immediately before opening the picker on Android 11 (API 30) and later the plugin calls `mkdirs()` on `Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)/mba.robin` and ignores the result; when it succeeds the listener only has to tap "Use this folder". The card wording (L.49.8) is correct whether or not the folder was created.
- The existing check that the picked folder's name is `mba.robin` (letter case ignored) stays. A different folder is refused with string S12 and nothing is stored.

**L.49.4 Order of the search for a model, and what the listener sees.** "Location state" is one of: `shared` (the shared folder is readable and writable now), `ask` (a shared folder is possible but the app has no access yet), `ask-again` (web only: a remembered folder whose permission the browser reset), `lost` (Android: a kept permission no longer works, or the folder is gone), `private-chosen` (the listener pressed the keep-private button; stored under the existing key `sanctissimissa.kokoro.privateApproved.v1`), `private-only` (web without a folder picker). Desktop is always `shared`.

When a model is needed (the listener presses Listen, or opens the voice controls), in this order:
1. Location state `ask`, `ask-again` or `lost`: show the matching card (S1, S4 or S5) and do nothing else. No network request and no private download happens while one of these cards is showing. Pressing the folder button opens the picker (or, for `ask-again`, the browser's permission prompt); pressing the keep-private button sets `private-chosen`.
2. For each file the selected model needs (L.49.7), take the first source that verifies (L.49.6): (a) the shared folder, `models/sha256/…`; (b) the shared folder's older location `shared-assets/kokoro-82m/…`; (c) the app-private store in the same two layouts. Sources (a) and (b) are skipped when the location state is `private-chosen` or `private-only`.
3. A file found only in (b) or (c) while the location state is `shared` is used at once, because it has already passed L.49.6, and is published into (a) by the writer in L.49.9 beside the reading; listening never waits for that copy. While the copy runs the status line shows S9. Nothing unverified is ever used: the check comes before use, and only the saving may trail behind. The copy it was found in is left in place: the organization convention forbids deleting or moving earlier files. (Cost: about 93 MB stays in the app's private storage on a device where the voice was downloaded privately first.)
4. Every file found: the model is ready. The status line shows S6 when every file came from the shared folder, and nothing when it came from private storage. No question is asked.
5. Some file missing: show the download offer S7 (S8 when some files were found), naming the size still to fetch and the destination. The destination is the shared folder when the location state is `shared`, otherwise the private store. Nothing is fetched until the listener presses Download; the existing metered-connection card and its "Wait for Wi-Fi" choice still apply after that. Downloaded files are verified (L.49.6); a verified file is used at once and its publication by L.49.9 runs beside the reading. The order of use and saving, and what is held in memory meanwhile, is L.47.9's subject: if both sections are signed, L.47.9 governs that order and L.49 governs where the file is looked for, where it is saved, and the cards. If a publication fails or the application closes before it ends, the file has no `.complete` marker, is never used from the folder, and is offered again next time.
6. If the location state turns `lost` during a download or publication, the download stops, the card S5 is shown, and nothing is written to private storage in its place.

**Choosing (kind `voice` only; for `search` see L.49.7.1).** The model selector that already exists in the voice controls (`VoiceGateCard`, "On-device audio model") lists every registered model for that kind and language (L.49.7). Each option's label ends with one closed suffix: S13 when every file is in the shared folder, S14 when every file is in private storage only, S15 with the megabytes still to fetch otherwise. With one registered model the selector shows that one option. A second or later model appears here the moment its engine is registered; picking an option that is already on the device switches to it with no download, and picking one that is not shows the download offer for it. The app never offers a model it cannot run, even if that model's files are in the folder.

**L.49.5 The web version.** A browser page cannot look in a device folder on its own. (1) Browser with a folder picker: card S2 asks the listener to pick `mba.robin` once; the browser remembers the folder for this site. On a later visit the browser may have reset the permission to "ask": `grantedDirectory()` in `src/core/storage/sharedAssets.ts` then reports `ask-again` instead of falling through to browser storage, card S4 is shown, and its Allow button calls `requestPermission({mode:'readwrite'})` on the remembered folder from that click. (2) Browser without a folder picker: location state `private-only`; the model is kept in the browser's storage for this site, the storage line says S11, and the app never says or implies that another app can use it. (3) The web version served over plain `http` from anything other than `localhost` cannot verify files and keeps the existing refusal. The installed web app (PWA) follows the same three rules as the browser it runs in.

**L.49.6 Is a found file complete, and is it the right one.** A file counts only when all hold: it sits in a folder named by its SHA-256; that folder has the `.complete` marker (a download still in progress, or one that died, has none); its size equals the pinned byte count; and the SHA-256 of the bytes actually read equals the pinned value. The check is made every time the file is loaded, not once. The pinned values come from the app's own list (L.49.7), never from `meta.json`, the `hf` index or the file name: those help find a file and prove nothing. A file that fails is never loaded and never passed to an engine. If a folder with a `.complete` marker fails the size or SHA-256 check, the status line shows S10, the file is treated as missing, and a newly downloaded verified copy replaces the damaged file by the writer in L.49.9; that is the only case in which the app overwrites anything in the shared folder. The app never deletes anything in the shared folder: other apps may be using it. Space is freed by the listener in the Files app.

**L.49.7 Registered models (closed set).** "Kind" is `voice` or `search`.

| Kind | Model | Languages | Engine | Files (pinned) | Size | State in this section |
|---|---|---|---|---|---|---|
| voice | `kokoro-82m-v1.0-q8`, label "Kokoro-82M · English" | English | `kokoro-onnx` (built) | the four files of `MODEL_FILES` and one voice file of `VOICE_FILES` in `src/core/tts/kokoroAssets.ts`, unchanged | 92,887,010 bytes with one voice (shown as 93 MB); each further voice 522,240 bytes | live |
| search | `Qwen/Qwen3-Embedding-0.6B-GGUF` revision `370f27d7550e0def9b39c1f16d3fbaa13aa67728`, file `Qwen3-Embedding-0.6B-Q8_0.gguf` | all | none built | SHA-256 `06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439`, 639,150,592 bytes (read from Hugging Face 2026-12-24; licence Apache-2.0) | 639,150,592 bytes (shown as 639 MB) | recorded, not offered; the only search model, see L.49.7.1 |

**L.49.7.1 The search model: recognising the right one and refusing any other.** A voice can be swapped for another voice; a search model cannot. The numbers stored with each book were made by one exact file with one exact recipe, and a search embedded by any other file, or by the same file with another recipe, returns passages that look plausible and are wrong, with nothing on screen to show it. Therefore, for kind `search`:
- The set has exactly one member and the listener is never offered a choice or "another" model. The selector of L.49.4 does not exist for this kind. The offer is only ever: use the one found, or download that one.
- The app recognises the model by content alone: a file whose SHA-256 is `06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439` and whose size is 639,150,592 bytes, checked by L.49.6. Its name, its folder, and the repository named in the `hf` index are not evidence.
- Everything else in the shared folder is refused for search, without exception and without a prompt: the same model in another precision (`Qwen3-Embedding-0.6B-f16.gguf`, 1,197,629,632 bytes, is in the same repository), any other quantization or conversion of it, the 4B and 8B models used in the earlier pilot, and any other embedding model another app has put there. A refused file is left untouched and is not mentioned to the listener; the app simply behaves as if the model were not on the device and offers the download of the right one.
- A book's vectors are used only when that package's `model_policy` is exactly `qwen3-embedding-0.6b-q8_0:last:plain:prefix512:l2:f32le:v1`. A package with any other value, or none, is not searched by meaning, and the app says so for that book rather than mixing results. The built-in 128-number vectors in `missal.db` are never compared with these 512-number vectors, in either direction.
- The recipe is part of the identity and is closed: llama.cpp on the processor only (no graphics layers), last-token pooling, plain text with no instruction prefix, the first 512 of the 1,024 numbers, then scaled to length one, stored as 32-bit little-endian floats. An engine that cannot reproduce this exactly must not be used for search even with the right file.
- Replacing the model later means re-embedding every book and changing this row, the SHA-256 and the policy string together through a signed section. It is never a setting.

**L.49.7.2 What this section does and does not do for search.** The search row and L.49.7.1 are the rule the search model will be held to. Because the app has no engine that can run it and no designed feature that uses it (L.49.0), this section adds no code, no screen and no download for it, and the app must not offer or fetch it: L.49.1 forbids offering a model the app cannot run, and a 639 MB download that nothing uses would be a defect. The section that designs search by meaning in the app, when the operator asks for one, inherits L.49.1 to L.49.3, L.49.5, L.49.6, L.49.7.1 and L.49.9 unchanged, and must itself define what L.49 deliberately leaves out: the native command that returns a vector, how the app reads a book package's vectors, the search screen, the platforms it runs on (L.49.0 lists which have an engine), measured memory and speed on real phones, and, on Android, downloading and reading the file natively inside the picked folder so that 639 MB never passes through the page (the same Java memory limit as L.46.1). Until then search keeps using the built-in method and needs no model. A trained Latin voice (project note "Latin voice") becomes a second `voice` row through its own signed section and then appears in the selector by L.49.4 with no further change here.

**L.49.8 Wording (closed set, exact). `{label}` is the model label, `{n}` whole megabytes (bytes ÷ 1,000,000, rounded up).**
- S1 (Android, state `ask`): title "Look in the shared folder first"; text "Another app may already have put this voice on your device. Open Documents, choose the mba.robin folder (make it if it is not there), then tap Use this folder."; buttons "Choose folder" and "Keep it in this app only".
- S2 (web with folder picker, state `ask`): title "Look in the shared folder first"; text "Another app may already have put this voice on this computer. Choose the mba.robin folder (make it if it is not there)."; buttons "Choose folder" and "Keep it in this browser only".
- S4 (web, state `ask-again`): title "Allow the shared folder again"; text "The browser needs your permission again to read mba.robin."; buttons "Allow" and "Keep it in this browser only".
- S5 (Android, state `lost`): title "The shared folder is no longer available"; text "mba.robin was moved, renamed or its permission was removed. Choose it again."; buttons "Choose folder" and "Keep it in this app only".
- S6: "Found in the shared folder. No download needed."
- S7: title "{label} is not on this device yet"; text "Download {n} MB into the shared mba.robin folder?" or, for a private destination, "Download {n} MB into this app only?" (Android, desktop) or "Download {n} MB into this browser only?" (web); button "Download".
- S8: same as S7 with text beginning "Part of it is already here. Download the missing {n} MB into …".
- S9: "Copying {label} to the shared folder…"
- S10: "A copy in the shared folder is damaged and was not used."
- S11 storage line: "Shared folder: mba.robin" | "This app only (not shared)" | "This browser only (not shared)". Beside the second and third, where a shared folder is possible, the existing button reads "Use shared folder".
- S12: "That folder is not named mba.robin. Choose or make a folder named mba.robin."
- S13 " · in shared folder"; S14 " · in this app"; S15 " · download {n} MB".
- S16 (missing, no connection): "{label} is not on this device and there is no connection."
- S17 (desktop, shared folder cannot be created or written): "The shared folder cannot be written: {path}".
- S18, while the device is searched (L.49.4 step 2): "Looking for {label} on this device…"
- S19, while files are fetched: "Downloading {label}…"
- S20, while the engine starts: "Preparing the voice…"
There is no S3. These replace: "Select the shared mba.robin folder to reuse Kokoro assets across apps.", "Choose the shared mba.robin folder", "Use private storage instead", "Use browser storage instead", "Choose shared folder", "Shared folder not granted. Choose the mba.robin folder or explicitly use non-shared storage.", "mba.robin shared storage", "This browser origin only", "Private app storage (not shared)", "Checking local files", "Verified installed", "Download required", "Storage permission required", "The selected model or voice is not installed. Download only the missing verified files?", "Download missing files", "Kokoro files missing or damaged. Connect to download the verified assets." (replaced by S16) and "Download the verified Kokoro assets to enable on-device audio." (a note set while the metered-connection card is showing, which that card never displays; it becomes no note at all). The metered-connection card keeps its own visible wording.

*Progress lines and draft L.47 (PR 30), in either order.* Today's three progress lines are "Checking verified shared model assets…", "Downloading verified Kokoro assets…" and "Initializing on-device Kokoro inference…". L.47.10 replaces the same three with its M1 to M4, which also carry megabyte counts. So that no order of building leaves "Kokoro assets" on screen: if L.49 is built and L.47 is not, S18, S19 and S20 replace the three lines in that order and nothing else about progress changes. If L.47 is built, before, after or together with L.49, M1 to M4 are the progress lines and S18 to S20 are not used, with one exception: S18 is still shown during the search of L.49.4 step 2 until the first byte is read or fetched, since L.47 has no line for that moment. S20 and M3 are the same words on purpose. Whichever section is built second removes the other's superseded lines in its own CHECKLIST tasks; neither build may leave both sets in the code.

*Card layout.* In every card that uses `.voice-gate-copy` the title (`strong`) and the sentence (`span`) are inline today and touch with no space ("Kokoro-82M · EnglishThe selected model…"). `src/ui/library/library.css` gains exactly: `.voice-gate-copy > strong { display: block; margin-bottom: 2px; }`. The title then sits on its own line above the sentence in S1, S2, S4, S5, S7, S8 and the metered-connection card alike. No other style changes.

**L.49.9 Two apps using the folder at once.** Every writer follows the same steps, whichever app it is: write the bytes to a new uniquely named file (desktop: under `models/staging/`; Android and web: a uniquely named document in the target folder); check its size and SHA-256; look again whether a verified copy has appeared in the meantime, and if so discard its own and use that one; otherwise move it to its final name, write `meta.json`, write `.complete` last; then add its line to the `hf` index by reading the current file and writing back the merged content. Two apps asked at the same moment may each download the same file, on every platform: nothing stops the second download, and that is accepted (the cost is one wasted download in a rare case). What is guarded is publication. On desktop the existing lock file under `locks/` lets only one app publish a given file at a time; an app that finds the lock held waits two seconds, looks again for a verified copy and uses it, and repeats this up to thirty times before reporting the lock as stuck. Android's picker interface and the browser give no lock that works between apps; there, because a file's folder is named by its SHA-256, both results are identical, the later writer finds `.complete` and discards its own, and neither can damage the other. Readers ignore anything without `.complete`, so a half-written file is never used. One app reading a file while another is running the engine on it is safe: published files are never modified, except the replacement of a damaged file in L.49.6, which a reader detects by the SHA-256 check and retries once.

**L.49.10 Files (closed set).** `src/core/tts/kokoroEngine.ts` (only `doPrepare`, `cacheBytes`, `downloadFile`, `storageStatus`, `chooseSharedFolder`, `usePrivateStorage`, including the notes those functions set; the playback functions that L.45 and L.47 change are not touched); `src/core/tts/types.ts` (the location state and per-option suffix fields of `TtsPlaybackState`); `src/ui/tts/VoiceGateCard.tsx`; `src/ui/library/library.css` (the one rule in L.49.8); `src/core/storage/sharedAssets.ts` (`grantedDirectory` reporting `ask-again`, a `requestSavedPermission()` method, a private-store lookup usable while the location is `shared`, and replacement of a damaged object); `src-tauri/gen/android/app/src/main/java/mba/robin/helloword/SharedAssetsPlugin.kt` (`choose` as in L.49.3, a `lost` reply instead of a thrown message, private lookup, damaged-object replacement); `src-tauri/src/shared_assets.rs` (private lookup on mobile, damaged-object replacement, S17 path reporting on desktop). No change to `AndroidManifest.xml`, `src-tauri/src/model_store.rs`, `src/core/model-store/*`, `src/ui/ModelPicker.tsx`, `src/core/vector/embed.ts`, the worker or any pinned file list.

**L.49.11 Acceptance (real devices and builds; a passing build proves none of it).** Record for each: device or browser, Android version, the folder path, the file hashes, and whether any network request for a model file was made.
1. Android, signed build, fresh install, another family app (or a hand-made copy) having already placed the verified voice files in `Documents/mba.robin`: press Listen in aeroplane mode; card S1 appears; the picker opens in Documents; after "Use this folder" the voice speaks, S6 shows, and no network request was made.
2. Android, fresh install, empty or absent folder, online: S1, pick the folder, S7 names 93 MB and the shared folder, Download, voice speaks; the Files app shows `Documents/mba.robin/models/sha256/…` with `.complete`; a second family app (or the same app after clearing its data and picking the folder again) then speaks in aeroplane mode with no download.
3. Android: choose "Keep it in this app only", download, then press "Use shared folder" and pick the folder: S9 shows, the files appear in the shared folder, no network request is made.
4. Android: rename the folder in the Files app while the app is closed; next Listen shows S5, not an error string, and makes no private download. Pick a folder with another name: S12.
5. Android versions: one device or emulator each on Android 7 (API 24 or 25), Android 10 (API 29) and the current release; record where the picker opened and whether the folder had been created for the listener.
6. Damaged copy: truncate the large file in the shared folder; next Listen shows S10 then S7; after Download the file verifies and a second app can use it.
7. Linux, Windows and macOS builds: no card is shown; the voice files are under the path in L.49.2; a second family app or a second install reuses them offline.
8. Web, Chromium on a desktop: S2, pick the folder, voice speaks from files placed there by the desktop app with no download; close and reopen the browser and confirm either silent reuse or S4, never a silent switch to browser storage.
9. Web, Firefox or Safari: no folder card; S7 names "this browser only"; storage line S11 third form.
10. Two apps at once, desktop and Android: start the download in both; both finish with a working voice, the folder holds one verified copy of each file, and neither app shows an error.
11. The Android manifest of the built APK lists no storage permission, and the Play Console shows no new permission declaration request.

### L.50 — Reader text: no stray "v." or "r.", and only the matching words light up (SM-READER-TEXT-20261224)
**Metadata:** owner/operator Robin; drafted 2026-12-24 Toronto; canonical repository rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05, master at 935f21d. **Status: DRAFT, awaiting operator signoff. Until DOCS/ARCHITECTURE-SIGNOFF.md records it, no CHECKLIST task and no code may cite this section.** Precipitating defects, seen in v3.27.68439: (1) a bare "v." stands before the Introit and many other texts, in both languages; (2) when words are selected, the words lit in the other language can begin or end in the middle of a word; (3) a highlight marks the whole line on the other language's side. This section changes how stored text is drawn, read aloud and exported, and how the matching words are found. `missal.db`, its approved hash, search, the calendar and every saved annotation stay byte for byte as they are.

**L.50.1 What the marks are.** Counted in the approved `missal.db`: 8,402 lines of Mass and Office texts begin with lower-case "v." and 7,863 with lower-case "r.", in 6,385 texts, Latin and English. They are printing instructions of the source for the initial letter of a paragraph ("v. Exsultáte Deo", "r. Per Dóminum nostrum"), not words and not verses. The real verse and response marks are the capitals "V.", "R.", "℣.", "℟.", and "P.", "S.", "M." for the speakers; none of those is touched. "v." inside a line is a chapter number in a citation ("Matth. v. 8") and is not touched. Two commentary lines begin with "v." as part of a citation ("v. 52)"); they are why the rule is limited to Mass and Office texts.

**Decision: hide, do not clean.** The marks stay in the database, because the build accepts only the operator-approved file (`scripts/sync-db.mjs` checks its SHA-256) and because saved highlights store character positions that include them.

**L.50.2 Hiding rule.** New `src/core/text/initialMark.ts` exports:
- `INITIAL_MARK = /^\s*[vr]\.\s*/`, case-sensitive.
- `hasInitialMarks(nodeKey: string): boolean`, true when `nodeKey` starts with `section:`.
- `stripInitialMarks(text: string): string`, which removes `INITIAL_MARK` from the start of every line; a line that is then empty or only `~` becomes empty. The number of lines does not change.

It is applied where text leaves the data, and nowhere else:

| Where | File | Change |
|---|---|---|
| Missal, Office and every other reader page | `BilingualText.tsx` | `TextLines` and `BilingualText` get `initialMarks: boolean`; `SectionReader.tsx` passes `hasInitialMarks(s.nodeKey)`. `renderLine` drops the mark after the verse number and before the speaker mark, and adds its length to `shift`. A line left empty or only `~` is not drawn |
| Read aloud | `core/tts/wordTiming.ts` | `tokenizeEnglishLines` gets a third parameter `initialMarks = false`; both calls in `core/tts/kokoroEngine.ts` pass `hasInitialMarks(req.nodeKey)`. When true it starts the first word after the mark, so "v" is no longer among the spoken words; positions stay those of the stored line |
| First words on the map | `core/data/stationIncipits.ts` | `firstWords` uses `stripInitialMarks` in place of its present `\bv\.\s` replacement |
| Mass stop details | `core/data/stationPropers.ts` | `displayText` uses `stripInitialMarks` |
| HTML, Markdown and JSON export | `core/export/exportFormats.ts` | all three formats use `stripInitialMarks` on both languages |
| Similar passages and search results | `MeaningPanel.tsx` | the Latin and English of a hit whose key `hasInitialMarks` pass through `stripInitialMarks` before the snippet is built |

`ORDO_STATION_ANCHOR_AT.confiteor` in `src/core/model/massOrdo.ts` is matched against the drawn line and becomes `/^\s*(?:v\.\s*)?Confíteor Deo/i`, so the Confiteor stop still scrolls to its line.

**L.50.3 Positions stay true.** A saved position counts characters of the stored line; the screen now shows fewer. Each `span[data-line]` that hides characters carries `data-hidden` (stored characters before the text begins, minus characters drawn in their place) and `data-body` (the stored position where the text begins). `lineInfoAt` returns `max(data-body, drawn length + data-hidden)`; without the attributes it returns what it returns today. The same two attributes are set for Scripture lines, whose "98:7 " is drawn as a small "7": selections there are at present two or more characters off. For annotations in Scripture, whose saved positions carry that error, the position is checked against the saved words and, when they differ, moved to the occurrence of those words on the same line nearest to the saved position; when there is none, today's drawing is kept. The saved record is not rewritten.

The selection echo is drawn by `renderLine` as one more set of ranges, in the two-column and the interleaved layout alike, not by cutting the line in three first. Verse numbers and hidden marks therefore look the same whether or not a selection is active. On a line with an echo, highlights are not drawn, as today; the rule of L.45.9 for the spoken word is unchanged.

**L.50.4 Finding the matching words.**

*Why it fails now.* `alignPhrase` copies the selected share of the first and last word onto the other language, or, without evidence, projects letter positions; both can stop inside a word. It also measures positions as if every gap were one space, and looks each word up in the first line that contains it rather than in the selected line.

*New rule in short.* The unit is the whole word. A generated table says how strongly a Latin and an English word translate each other in this corpus. Within a line each word may be linked to at most one word of the other language, and it is linked only when the choice is strong and unambiguous. Selecting words lights the words linked to them. A word without a link lights nothing; the soft band on the matching line, which is there today, still shows where the translation is.

*Words.* First `LEAD = /^(?:\d+:\d+\s+)?\s*(?:[vr]\.\s*)?(?:[V℣PR℟SM]\.\s*)?/` is skipped at the start of the line (verse number, initial mark, speaker mark). In the rest, a word is a match of `/[\p{L}\p{N}]+(?:[\p{M}'’-]+[\p{L}\p{N}]+)*/gu`. Its form is the match without a final `'s` or `’s`, passed through `normalizeText`, with spaces removed: "Lord’s" becomes "lord", "Dómini" "domini". A match whose form is empty (digits only) is not a word. What is lit is always the whole match.

*The table.* New `src/core/text/wordPairs.json`, made by new `scripts/build-word-pairs.mjs` from the approved `missal.db` and committed. It is run by hand when the approved corpus changes; it takes about three minutes.
1. Take every text whose Latin and English have the same number of lines, in `node.key` order. Pair line with line. Drop pairs where either side is blank or the Latin begins with `!`, and exact repeats of a pair. 62,059 pairs remain. Within a line each form counts once.
2. Translation shares, one direction (IBM Model 1). Every source line also contains the empty word. All shares start at 1. Repeat six times: for each target word of each line, divide a count of 1 among the source words of that line, the empty word included, in proportion to their shares for that target word; add these counts up over all lines; the new share of target `t` for source `s` is count(s, t) divided by the sum of the counts of `s`. Keep the shares and counts of the sixth round, without the empty word and without counts below 0.5.
3. Do step 2 from Latin to English and from English to Latin. For a pair kept in both, with shares `p`, `q` and the smaller count `c`, the strength is `√(p × q) × c / (c + 1)`.
4. Do steps 2 and 3 a second time on stems instead of forms. Forms under 5 letters are their own stem. A longer Latin form is cut to its first `min(7, max(4, length − 3))` letters. A longer English form loses one final `ings`, `ing`, `ed`, `eth`, `est`, `es`, `s`, `ly` or `e`.
5. The score of a Latin and an English form that occur together in at least one pair is `Math.round(100 × the larger of the strength of the two forms and the strength of their two stems)`. Keep scores of 20 or more. English "the", "a" and "an" are left out.

Shape: `{ "source": "<SHA-256 of missal.db>", "la": { "<latin form>": "<english form>:<score> …" } }`, all keys and entries sorted. The one table serves both directions; `loadWordPairs()` in `align.ts` loads it with a dynamic `import()` once per run, the first time a reader needs it. Two separately written programs, one in Python and one in Node, gave the same 24,882 pairs with the same scores: 17,895 Latin and 6,333 English words, 0.5 MB, 0.1 MB compressed.

*Links within one line.* Words containing a digit, and "the", "a" and "an", are never linked. The place of word number `i` (from 0) among `n` words is `(i + 0.5) / n`.
1. Every word chooses the form in the other line that has the highest score with it in the table; between equal scores, the first in alphabetical order. No score, no choice.
2. For each English form `f` chosen by Latin words: let `m` be the highest score among those Latin words, and `I` the ones whose score is at least `0.6 × m`. Let `J` be the English words of form `f` whose own choice is the form of a word in `I`. If `J` is empty, nothing is linked.
3. When `I` and `J` have the same size, they are linked in order: first with first, second with second.
4. Otherwise each word of `I` is linked to the nearest word of `J` by place, but only when every other word of `J` is farther from it by at least 0.12, and every other word of `I` is farther from that word of `J` by at least 0.12. A word that fails this is not linked.

*What lights.* `alignPhrase(pairs, block, selection)` takes the loaded table in place of the database and returns `{ dstLang, dstLine, runs }`, where `runs` is a list of start and end positions in the other line, or null when there are none.
1. The selected words are those the selection touches, wholly or in part. When they are all the words of the line, the one run is the whole other line, from its first word to its last.
2. Otherwise take the words linked to the selected words, in the order of the other line. Two neighbours are joined into one run when at most two words stand between them and none of those is linked to anything. No other joining is done, so words that belong to unselected words stay dark.

There is no distance rule and no middle vote any more: each lit word stands on its own link.

*How good it is.* The rule was fixed on other lines first. Then 420 selections were drawn by a fixed hash from Mass and Office texts, 150 single words and 60 runs of three words in each language, and every lit result was read against both lines by Claude:

| Selection | Right | Wrong | Nothing lit |
|---|---|---|---|
| One Latin word (150) | 102 | 2 | 46 |
| One English word (150) | 60 | 1 | 89 |
| Three Latin words (60) | 48 | 5 | 7 |
| Three English words (60) | 43 | 1 | 16 |

Of the results that lit something, 3 in 165 single words and 6 in 97 runs of three contain a wrong word: about 1 in 55 and 1 in 16. "Right" means that no lit word is wrong; not every selected word need have a match. English words light less often because "the", "of" and "shall" mostly have no Latin word of their own. The wrong ones are loose or partly missing translations, "Incipit" lit as "Lesson" in headings, and small words such as "autem" and "per" taken from another clause. A corpus rule cannot remove these entirely, so the lit words are an aid and not a dictionary; the application makes no claim beside them. The judgements have not been checked by a Latinist.

The sample, with positions, results and verdicts, is `word-matching-sample.json` (SHA-256 `fc7d135208331f1a7e020472759326092f9002e80dd8d46a5bf688b33e872db6`), kept in the project files and copied unchanged to `tests/fixtures/` when this section is built.

The small translation box shown on hover or tap (`wordEcho`) is not changed here.

**L.50.5 Highlights mark the matching words, old ones too.**

*Why it fails now.* Saving a highlight stores the right words as a range (`rangeAlt`) but the whole line as their text (`quoteAlt`). In the Missal the reader checks the one against the other, finds them different, looks for the text instead and so marks the whole line. A highlight made on a single word without selecting it first stores no range at all, and the whole line is marked by its text.

*New rule.*
- Drawing: for an annotation with a source range, the other side is worked out afresh from the resolved source range by `alignPhrase`, and every run is marked; the stored `rangeAlt` and `quoteAlt` are not used for drawing. Highlights made before this change are thereby corrected without being rewritten. A null result marks nothing on the other side.
- For annotations and sidecar highlights without a source range, `quoteAlt` is not used for drawing when it equals a whole line of the section (trimmed) and `quote` does not.
- Saving (`highlight`, Save annotation, and the companion's annotate): `quoteAlt` is the text of the runs of `alignPhrase`, joined with " … ", and is left out when there are none; `rangeAlt` is no longer written, because it holds one range only and drawing does not use it. The Annotations list shows `quoteAlt` as it does now. Share passage and Add to Journal/Homily notes keep sending the whole matching line, where it serves as context.
- A menu opened on a word without a selection (right-click) carries that word's own range: new `wordRangeAtPoint(x, y)` in `align.ts`, beside `wordAtPoint`, returns the text node and its start and end, and `SectionReader.tsx` turns them into the source range through `lineInfoAt`.
- Until the word pairs have loaded, only the source side is drawn; the reader redraws once when they arrive. If loading fails, that stays so and the failure is recorded through `debugEvent('reader', 'word-pairs.failed', …, 'warn')`.

A selection across several lines or both languages is unchanged by this section.

**Files:** new `src/core/text/initialMark.ts`, `src/core/text/wordPairs.json`, `scripts/build-word-pairs.mjs`; `src/core/text/align.ts`, `src/ui/BilingualText.tsx`, `src/ui/SectionReader.tsx`, `src/core/tts/wordTiming.ts`, `src/core/tts/kokoroEngine.ts` (the one argument only), `src/core/data/stationIncipits.ts`, `src/core/data/stationPropers.ts`, `src/core/export/exportFormats.ts`, `src/ui/MeaningPanel.tsx`, `src/core/model/massOrdo.ts`; tests below. No new dependency, permission or storage key. If L.47 is built first, its sentence splitting takes its words from the same `tokenizeEnglishLines` and needs no further change.

**Acceptance.** `tests/initialMark.test.ts`: "v. Exsultáte", "r. Per Dóminum", "v.Per Ipsum" lose the mark; "V. Glória", "R. Amen.", "Verbum", "(Matth. v. 8.)" and the two commentary lines do not; over the whole corpus exactly 8,402 "v." and 7,863 "r." lines change, the number of lines never does, and no capital mark is removed. `tests/align.test.ts` is brought in line with L.50.4: its two tests that ask for a partial word on the other side ("one-character" and "partial-word expansion/contraction") now ask for the whole word, citing this section, and its stub database is replaced by a small table. New cases: every run begins and ends on a word edge, for every one-word and three-word selection over 2,000 corpus lines in both directions; no word is linked twice; equal numbers of a repeated word link in order; unequal numbers at nearly equal distance link nothing; "Dómini" lights "Lord’s"; double spaces and a leading mark do not shift the result; no link returns null. `tests/wordMatchingSample.test.ts`: all 420 selections of the fixture give exactly the recorded runs, so a change in the rule or the table shows up and has to be judged again. In the Introit of 24 December "ejus" lights "His", "véniet" lights "come", and "terrárum" and "univérsi" light nothing. `tests/wordPairs.test.ts`: `source` equals the approved hash, the counts are those of L.50.4, and no English article is in the table. `tests/readerMarks.test.ts` on rendered output: the Introit shows no "v."; selecting its first word gives the stored position 3; a Scripture selection gives the stored position; an old saved highlight with a whole-line `quoteAlt` marks only the matching words; one without a match marks only its own side. Listening: the first spoken word of the Introit is its first real word. By hand in the web application and on the signed Android build, in both layouts, in Missal, Office and Scripture: the Introit in both languages, a selection dragged from two to five words, a highlight made from it, that highlight after a restart, a highlight on one word by right-click, and the Confiteor stop.

### L.51 — The whole Bible, every verse in its own place, in both languages (SM-BIBLE-WHOLE-20261224)
**Metadata:** owner/operator Robin; drafted 2026-12-24 Toronto; canonical repository rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05, master at 935f21d; approved corpus `corpus-2026.12.17-0845`, SHA-256 `9c35b030e7c228660d77acc1e82d7dbac2e4ba0e03e54ac9b0265d11ee05f57b`. **Status: DRAFT, awaiting operator signoff. Until DOCS/ARCHITECTURE-SIGNOFF.md records it, no CHECKLIST task, code, vendored file or database may be changed for it.** Numbered L.51 because L.46 to L.50 are taken by the open drafts (PR 26, 34, 28, 31, 33). Origin: the ingester thread found that catalogue works C001 (Douay-Rheims) and C062 (Clementine Vulgate), which are built from the app's own verse rows, are not whole.

**Problem today (measured on the approved corpus, every book and chapter, against two complete texts).**
The corpus holds 36,190 verse rows in 73 books and 1,291 chapters. The real Bible has 1,334 chapters.
1. *Latin:* 34,753 of 35,809 verses are present. The 1,056 missing verses are 43 whole chapters at the end of 20 books: Numbers 36; Josue 23–24; Judges 18–21; Ruth 3–4; 1 Paralipomenon 28–29; 2 Esdras 12–13; Judith 12–16; Esther 14–16; Proverbs 29–31; Ecclesiasticus 49–51; Jeremias 52; Ezechiel 45–48; Osee 12–14; Amos 8–9; Micheas 7; Zacharias 12–14; 2 Machabees 15; 1 Corinthians 16.
2. *English:* 1,121 verses are absent. 4,772 are filed under the wrong chapter or verse number. 3,375 of those sit in a row beside a Latin verse they do not translate; the other 1,397 sit in rows with no Latin. Example: Ruth has chapter 1 and a "chapter 2" that holds the Latin of the real chapter 2 with no English beside it and then, at "2:44" to "2:65", the English of the real chapter 4 with no Latin; chapter 3 is absent in both languages and the English of chapter 2 is absent.
3. 24 books are damaged (Genesis 40, Numbers, Deuteronomy 34, Josue, Judges, Ruth, 1 Paralipomenon, 2 Esdras, Judith, Esther, Psalms, Proverbs, Ecclesiasticus, Isaias 5, Jeremias, Ezechiel, Osee, Amos, Micheas, Zacharias, 1 and 2 Machabees, 1 Corinthians, James 1). The other 49 are whole and in place. Per-book table: `/mnt/project-files/bible-repair/bible-measurement-2026-12-24.md`.
4. About 2,650 English verses that are in the right place do not read as the standard Challoner text (most in the New Testament: the file follows an older revision and carries footnote asterisks).
5. 1,937 Latin verses show editing marks of the source (2,002 of the 35,809 in the source files): `[` and `]` in 1,826 source verses, and 199 labels in angle brackets in 195, such as `<Aleph>`, `<Sponsa>`, `<Prologus>`. The whole prologue of Ecclesiasticus sits inside verse 1:1.

**Cause.** Two faults together, and no check.
(a) The English file `VENDORED/douay-rheims/EntireBible-DR.json` (github.com/xxruyle/Bible-DouayRheims at eb1de6c) is defective as published. Its author's converter lost chapters and numbered the following chapters too low; its README says the result was never checked. The file as published today still has only 2 chapters of Ruth and 17 of Judges.
(b) `scripts/ingest-bible.mjs` takes the list of chapters of each book from that English file (`Object.keys(drBook)`), so every Latin chapter whose number is not in the English file is dropped; and it pairs Latin with English by chapter and verse number alone, so a misnumbered English chapter is laid beside a different Latin chapter.
(c) Nothing counts verses. `tests/bible.test.ts` checks the chapter count of only four undamaged books (Genesis, Psalms, Matthew, Apocalypse), accepts any chapter total from 1,289 to 1,350, and in its test dated 2026-08-17 explains the Judith and Ecclesiasticus misnumbering as a difference of tradition.
The Latin files are sound: `vul.tsv` and `vul-deutero.tsv` together hold 35,809 verses in 1,334 chapters, and their chapter and verse numbers are the same as the Clementine Text Project's own source archive (`Quasimodo.zip`, sourceforge.net/projects/vulsearch, 35,811 verses), except that the 2005 archive still counted John 11:57 and 2 Corinthians 1:24 as separate verses.

**What is wrong on screen today.**
| Screen | What a reader sees |
| --- | --- |
| Scripture reader (`BibleView`), chapter buttons (`ScriptureStrip`), chapter map (`ScriptureMap`) | The 43 chapters cannot be opened: Ruth offers 2 chapters, Judges 17. In the damaged books the English beside the Latin is a different verse, or one column is empty. |
| "Appears in the liturgy" panel and Scripture links from Mass and Office texts | 1,309 links from 328 Mass and Office texts lead to a verse row whose English is another verse. Citations into the 43 chapters have no link. |
| Haydock notes beside Scripture, the journal's connection cards | 2,122 notes sit beside the wrong English verse. 706 notes are absent because their verse rows do not exist (20,249 of 20,955 are attached). |
| Search, "similar passages", imagery atlas | The missing verses cannot be found; a misfiled English verse is found under the wrong reference. |
| Library works C001 and C062 | Built from these rows, so both are incomplete and are held back from embedding. |
| Mass and Office texts themselves | Not affected. Their text is Divinum Officium's own. The 17 passages that an earlier ingest filled from these two files (12 English, 5 Latin: Genesis 1 and 5–8, Matthew 26–28, John 1 and 6) lie outside the damaged chapters and are not changed by L.51. |

**L.51.1 Sources (closed set).**
| Language | Source | Location in the repository | SHA-256 | Size |
| --- | --- | --- | --- | --- |
| Latin | Clementine Vulgate, Clementine Text Project, public domain | `VENDORED/vulgate-clementina/vul.tsv` (unchanged) | `3de7eb155de67fd6ca7d31618ac22ab7ca6b82390300d9171e28c346d5312022` | 32,921 verses, 68 books |
| Latin | the same project's Tobias, Judith, Wisdom, Ecclesiasticus, Baruch | `VENDORED/vulgate-clementina/vul-deutero.tsv` (unchanged) | `3ba9803d55238ee5b17a575345ee628058efe32dfe60eb164360c72b680d2aca` | 2,888 verses, 5 books |
| English | Douay-Rheims, Challoner revision: Project Gutenberg eBook 1581, "The Bible, Douay-Rheims, Complete", UTF-8 plain text as updated 2023-09-23, `https://www.gutenberg.org/cache/epub/1581/pg1581.txt`; public domain | new `VENDORED/douay-rheims-challoner/pg1581.txt`, byte for byte as downloaded, with new `PROVENANCE.md` (the fields above and the download date) | `7d10da78d8ec97db53b4e2bd8719cc01e16106b44937a673ba34aa534a04c007` | 5,880,580 bytes, 35,805 verse lines |
`VENDORED/douay-rheims/` (the defective file, its per-book copies, licence and readme) is deleted from the repository in the same change; no script, test or document may read it afterwards. Only verse text taken from `pg1581.txt` goes into the corpus: the Gutenberg header, licence, name, chapter summaries and Challoner's notes are never copied into the database or the app.

**L.51.2 Reading the Latin.** One row per line of the two files, fields `title, abbreviation, book number, chapter, verse, text` separated by tabs; the book is found by the abbreviation column through the existing `BOOK_MAP`. The text is cleaned in this order: (1) in the three verses of L.51.5 the unnumbered part is cut out first; (2) every remaining label `<X>` becomes `X. ` (the label, a full stop, a space), so `<Aleph>Beati` reads "Aleph. Beati" and `<Sponsa>Osculetur` reads "Sponsa. Osculetur"; (3) every `[` and `]` is removed; (4) runs of spaces become one space and the ends are trimmed. Nothing else is changed: spelling (`ae` in one file, `æ` in the other) and the space before `:`, `;`, `?` and `!` stay as the source has them.

**L.51.3 Reading the English.** Only the text between the lines beginning `*** START OF` and `*** END OF` is read, line by line.
1. A line `<name> Chapter <n>` whose name is one of the 73 names in the table of L.51.7 starts that chapter.
2. A line matching `^(\d+)(a?):(\d+)\.\s*(.*)$` starts a verse; the following lines up to the next empty line continue it, joined by single spaces. (Seven verse lines have no space after the full stop, for example `19:18.They` in 2 Kings; the pattern accepts them.)
3. Every other paragraph (book introductions, chapter summaries, notes) is ignored, except the three passages of L.51.5.
4. Three places where the printed numbers are irregular (closed list): in Psalm 9 the lines `9a:1` to `9a:18` are verses 22 to 39; in Psalm 113 the second run `113:1` to `113:18`, which follows `113:8`, is verses 9 to 26; in Proverbs 12 two lines are numbered `12:12`, the first ("He that is delighted in passing his time over wine…") is the end of verse 11 and the second is verse 12.
After rule 4 every chapter's English verses are numbered without a gap from 1, except Psalm 115, which runs 10 to 19, and Psalm 147, which runs 12 to 20; that is how the Douay Bible prints them.

**L.51.4 One row per verse: the pairing.** The corpus has exactly one row for every Latin verse, with the Latin chapter and verse number as its key (`verse:<Book>/<chapter>/<verse>`): the liturgy cites Scripture by these numbers. The English of a row is the English verse of the same number, except in the 18 chapters below, where the two editions divide or number the text differently. "to and including «x»" means the English verse from its start through those words; "after «x»" means the rest. Parts are joined by one space.
| Chapter | Latin verse gets this English |
| --- | --- |
| 2 Kings 13 | 38: v.38 to and including «three years.» · 39: v.38 after it |
| Judith 4 | 5: v.5 to and including «passage of way,» · 6: v.5 after it · 7 to 17: English verse one lower (6 to 16) |
| Psalm 15 | 10: v.10 and v.11 |
| Psalm 19 | 9: v.9 to and including «set upright.» · 10: v.9 after it |
| Psalm 28 | 10: v.10 to and including «king for ever.» · 11: v.10 after it |
| Psalm 42 | 4: v.4 and v.5 to and including «upon the harp:» · 5: v.5 after it and v.6 |
| Psalm 115 | 1 to 10: English verse nine higher (10 to 19) |
| Psalm 125 | 6: v.6 and v.7 |
| Psalm 135 | 26: v.26 and v.27 |
| Psalm 147 | 1 to 9: English verse eleven higher (12 to 20) |
| Psalm 150 | 5: v.5 to and including «cymbals of joy:» · 6: v.5 after it |
| Proverbs 12 | 11: v.11 as joined by L.51.3 rule 4 |
| Ecclesiasticus 29 | 16: v.16 to and including «shield of the mighty,» · 17: v.16 after it · 18: v.17 · 19 to 35: English verse one lower (18 to 34) |
| Isaias 45 | 23: v.23 and v.24 · 24: v.25 · 25: v.26 |
| Isaias 46 | 11: v.11 to and including «I will do it.» · 12: v.11 after it · 13: v.12 |
| Amos 9 | 14: v.14 to and including «fruits of them.» · 15: v.14 after it |
| 1 Thessalonians 4 | 11: v.11 to and including «as we commanded you:» · 12: v.11 after it · 13 to 18: English verse one lower (12 to 17) |
| 2 Thessalonians 2 | 10: v.10 to and including «might be saved.» · 11: v.10 after it · 12 to 17: English verse one lower (11 to 16) |
Each quoted phrase occurs exactly once in its verse. Tested on the two files as they are: every one of the 35,809 Latin verses receives English, every English verse line is used exactly once and in order, and no character of the English is lost.
*Not faults, and left as they are:* in some chapters where both editions have the same number of verses a clause belongs to the end of one verse in the Latin and to the start of the next in the English (for example Genesis 7:2–3, Psalm 38:11–12, Matthew 16:3–4). Each language keeps its own edition's division. Psalms are numbered as in the Vulgate in both sources.
`drToKey(book, chapter, verse)` is the reverse rule for anything that cites the Douay numbers (Haydock's notes, highlights saved on English text): it returns the key of the row that receives the beginning of that English verse; outside the 18 chapters it returns the same numbers.

**L.51.5 Three unnumbered passages.** The Clementine text carries three passages that have no verse number; today they are buried in a numbered verse. Each becomes a row numbered 0 in its chapter, placed before verse 1, so that the numbered verse beside it is clean.
| Key | Latin | English |
| --- | --- | --- |
| `verse:Eccli/1/0`, title "Ecclesiasticus, Prologue" | in 1:1, the text after `<Prologus>` up to the first `[` | the paragraph after the line `THE PROLOGUE.` up to the line `Ecclesiasticus Chapter 1` |
| `verse:Thren/1/0`, title "Lamentations, Preface" | in 1:1, the text after `<Prologus>` up to the first `[` | the first paragraph after the line `PREFACE` ("And it came to pass … he said:") |
| `verse:Bar/6/0`, title "Baruch 6, Heading" | in 6:1, the words inside the label that begins `<Exemplar epistolæ`, followed by a full stop | the paragraph in Baruch chapter 6 that begins "A copy of the epistle that Jeremias sent" |
The Scripture reader and the chapter map print no number for a row numbered 0; everything else treats it as any other row. Total rows: 35,809 numbered and 3 unnumbered, 35,812.

**L.51.6 One loader, used everywhere.** New `scripts/bible-sources.mjs` is the only code that opens the three source files. It exports `BIBLE_SOURCES` (paths and the SHA-256 values of L.51.1), `BOOK_MAP` (moved here unchanged from `ingest-bible.mjs`, with the Gutenberg chapter-heading name of each book added: the existing Douay name, except `Canticle of Canticles` for `Cant`), `PAIRING` (the table of L.51.4 as data), `loadLatin()`, `loadEnglish()`, `pairedBible()` (the 35,812 rows in canonical order as `{ book, chapter, verse, latin, english }`), `drToKey()` and `EXPECTED` (the counts of L.51.7). It throws, naming the file, if a file's SHA-256 differs from `BIBLE_SOURCES`.
| File | Change |
| --- | --- |
| `scripts/ingest-bible.mjs` | Builds books, chapters and verses from `pairedBible()` only. The chapter list comes from the Latin. `book.meta.chapters` is the Latin chapter count; `vulSource` is always true. Verse titles, `text_blocks.section`, embeddings (from the Latin), search rows and `CITES` edges are made as today. |
| `scripts/scripture.mjs` | `Scripture` takes its Latin and English from `pairedBible()`, so a future full ingest fills a broken liturgical citation with the same text the reader shows. The five books it could not serve in Latin (`null` in its table) are served. Its constructor arguments are removed; `ingest-corpus.mjs` and `tests/ingest.test.ts` construct it without paths. |
| `scripts/ingest-commentary.mjs` | A note's verses are found with `drToKey()`. The note's own key and title keep Haydock's numbers. |
| `scripts/bootstrap-db.mjs` | Its own copy of the Bible reading (the `loadVulgate` function and the block "6. Vendored Sacred Scripture") is replaced by `pairedBible()`. |
| `scripts/ingest-corpus.mjs` | Writes two more `corpus_meta` rows: `bible_numbering` = `clementine-1`, and `bible_sources` = the three SHA-256 values joined by commas. |

**L.51.7 Expected counts (the check uses these).** Totals: 73 books, 1,334 chapters, 35,809 Latin verses, 35,805 English verse lines (35,804 verses after the Proverbs 12 join).
| Key | Gutenberg heading name | Chapters | Latin verses | English verse lines |
| --- | --- | --- | --- | --- |
| Gen | Genesis | 50 | 1530 | 1530 |
| Ex | Exodus | 40 | 1211 | 1211 |
| Lev | Leviticus | 27 | 858 | 858 |
| Num | Numbers | 36 | 1288 | 1288 |
| Deut | Deuteronomy | 34 | 959 | 959 |
| Jos | Josue | 24 | 658 | 658 |
| Judic | Judges | 21 | 618 | 618 |
| Ruth | Ruth | 4 | 85 | 85 |
| 1Reg | 1 Kings | 31 | 811 | 811 |
| 2Reg | 2 Kings | 24 | 695 | 694 |
| 3Reg | 3 Kings | 22 | 817 | 817 |
| 4Reg | 4 Kings | 25 | 719 | 719 |
| 1Par | 1 Paralipomenon | 29 | 940 | 940 |
| 2Par | 2 Paralipomenon | 36 | 822 | 822 |
| 1Esdr | 1 Esdras | 10 | 280 | 280 |
| 2Esdr | 2 Esdras | 13 | 404 | 404 |
| Tob | Tobias | 14 | 298 | 298 |
| Judith | Judith | 16 | 346 | 345 |
| Esth | Esther | 16 | 275 | 275 |
| Job | Job | 42 | 1070 | 1070 |
| Ps | Psalms | 150 | 2527 | 2528 |
| Prov | Proverbs | 31 | 915 | 916 |
| Eccle | Ecclesiastes | 12 | 222 | 222 |
| Cant | Canticle of Canticles | 8 | 116 | 116 |
| Sap | Wisdom | 19 | 439 | 439 |
| Eccli | Ecclesiasticus | 51 | 1592 | 1591 |
| Is | Isaias | 66 | 1292 | 1292 |
| Jer | Jeremias | 52 | 1363 | 1363 |
| Thren | Lamentations | 5 | 154 | 154 |
| Bar | Baruch | 6 | 213 | 213 |
| Ezech | Ezechiel | 48 | 1272 | 1272 |
| Dan | Daniel | 14 | 531 | 531 |
| Os | Osee | 14 | 198 | 198 |
| Joel | Joel | 3 | 73 | 73 |
| Amos | Amos | 9 | 147 | 146 |
| Abd | Abdias | 1 | 21 | 21 |
| Jon | Jonas | 4 | 48 | 48 |
| Mich | Micheas | 7 | 104 | 104 |
| Nah | Nahum | 3 | 47 | 47 |
| Hab | Habacuc | 3 | 56 | 56 |
| Soph | Sophonias | 3 | 53 | 53 |
| Agg | Aggeus | 2 | 38 | 38 |
| Zach | Zacharias | 14 | 211 | 211 |
| Mal | Malachias | 4 | 55 | 55 |
| 1Mach | 1 Machabees | 16 | 929 | 929 |
| 2Mach | 2 Machabees | 15 | 558 | 558 |
| Matt | Matthew | 28 | 1070 | 1070 |
| Marc | Mark | 16 | 677 | 677 |
| Luc | Luke | 24 | 1151 | 1151 |
| Joann | John | 21 | 879 | 879 |
| Act | Acts | 28 | 1004 | 1004 |
| Rom | Romans | 16 | 433 | 433 |
| 1Cor | 1 Corinthians | 16 | 437 | 437 |
| 2Cor | 2 Corinthians | 13 | 255 | 255 |
| Gal | Galatians | 6 | 149 | 149 |
| Eph | Ephesians | 6 | 155 | 155 |
| Phil | Philippians | 4 | 104 | 104 |
| Col | Colossians | 4 | 95 | 95 |
| 1Thess | 1 Thessalonians | 5 | 89 | 88 |
| 2Thess | 2 Thessalonians | 3 | 47 | 46 |
| 1Tim | 1 Timothy | 6 | 113 | 113 |
| 2Tim | 2 Timothy | 4 | 83 | 83 |
| Tit | Titus | 3 | 46 | 46 |
| Philem | Philemon | 1 | 25 | 25 |
| Hebr | Hebrews | 13 | 303 | 303 |
| Jac | James | 5 | 108 | 108 |
| 1Petr | 1 Peter | 5 | 105 | 105 |
| 2Petr | 2 Peter | 3 | 61 | 61 |
| 1Joann | 1 John | 5 | 105 | 105 |
| 2Joann | 2 John | 1 | 13 | 13 |
| 3Joann | 3 John | 1 | 14 | 14 |
| Jud | Jude | 1 | 25 | 25 |
| Apoc | Apocalypse | 22 | 405 | 405 |

**L.51.8 Rebuilding the approved corpus.** Divinum Officium is not vendored in this repository, so the corpus cannot be made again from nothing here. New `scripts/rebuild-bible-plane.mjs` (`npm run bible:rebuild`) changes only the Scripture part of the approved corpus and proves that it touched nothing else:
1. Open a copy of the approved `assets/missal.db` and refuse to start unless its SHA-256 is `9c35b030…5f57b`.
2. Compute the fingerprint F: SHA-256 over, in id order, every row of `nodes`, `text_blocks` and `embeddings` whose node kind is `file`, `section` or `concept`; every row of `edges` whose `rel` is not `HAS_CHAPTER`, `HAS_VERSE`, `CITES` or `COMMENTS_ON` and whose two ends are both of those kinds; every `search` row whose key begins `section:`; and every row of `office_psalm_schema`, `office_nocturn_versicle`, `office_skeleton`, `kalendar` and `kalendar_transfer`.
3. In one transaction delete every node of kind `book`, `chapter`, `verse` and `commentary` with its `text_blocks`, `embeddings`, `search` rows and every edge that touches it.
4. Run, in this order, the same functions a full ingest runs: `ingestBiblePlane(db)`; the verse imagery pass (moved unchanged out of `ingest-corpus.mjs` into an exported function `tagVerseImagery(db)` in `ingest-bible.mjs`, called from both places); `ingestCommentary(db)`.
5. Write `corpus_meta`: `corpus_version` = `corpus-<UTC date as YYYY.MM.DD>-<HHMM>`, `built_at`, `bible_numbering`, `bible_sources`, and `description` = "Whole Bible: 35,812 rows from the Clementine Vulgate and the Challoner Douay-Rheims (Gutenberg 1581), paired by the L.51 table". `VACUUM`.
6. Compute F again; if it differs from step 2, delete the output and fail.
7. Run the check of L.51.9 on the output; if it fails, delete the output and fail.
8. Write the result to `assets/missal.db` and `public/missal.db`, compress it with `zstdCompressSync` of `node:zlib` at compression level 19, and split it into `build-input/missal.db.zst.NN` parts of 4,194,288 bytes, replacing the old parts. Print the new SHA-256.
`scripts/sync-db.mjs` then carries the new SHA-256 in place of the old one, reads every `build-input/missal.db.zst.NN` in ascending order instead of a fixed thirteen, and its last line reads `Approved corpus: <sha>` (today it reads "Approved December 17 missal:"). `tests/bible.test.ts` expects for Genesis 1:1 the English "In the beginning God created heaven, and earth." (the comma is the Challoner text), exactly 1,334 chapters and 35,812 verses, and its 2026-08-17 test requires Latin and English in every verse of Tobias, Judith, Wisdom, Ecclesiasticus and Baruch. `DOCS/MISSAL-DB-VERSIONS.md` gets the entry (what changed, the counts, the SHA-256, the predecessor's SHA-256); `DOCS/CORPUS-SCHEMA.md` gets the two `corpus_meta` rows and the row-0 rule. Expected Haydock result: 20,955 of the 20,965 notes in the vendored files attach (706 more than today); the other 10 cite verse numbers that do not exist in the Douay text (Psalms 3, 1 Corinthians 3, Apocalypse 2, Ecclesiasticus 1, 2 Corinthians 1) and stay out, as today. The 815 Catena Aurea notes are unchanged.

**L.51.9 The check that fails if a verse is missing or misfiled.** New `scripts/verify-bible.mjs` (`npm run bible:verify`). It exits with an error, naming the first book, chapter and verse at fault, if any of these does not hold:
1. The three source files have the SHA-256 values of L.51.1.
2. Latin: 73 books; per book the chapter and verse counts of L.51.7; in every chapter the verses are numbered 1, 2, 3 … without a gap.
3. English: per book the verse-line counts of L.51.7; in every chapter the verses are numbered without a gap from 1 (Psalm 115 from 10, Psalm 147 from 12).
4. In every one of the 1,334 chapters the Latin and the English have the same number of verses, except exactly the 18 chapters of L.51.4, where the difference is the one the table implies. This is the test for misfiling in a source: the two files were typed by different people from different books, so a lost or shifted chapter in either one breaks it.
5. Pairing: every Latin verse receives non-empty English; every English verse line is used exactly once, in order; every quoted phrase of L.51.4 occurs exactly once in its verse.
6. The database: exactly 35,812 verse nodes, 1,334 chapter nodes, 73 book nodes; the key, Latin and English of every verse row equal, character for character, the row `pairedBible()` gives; no verse row has an empty Latin or English; every book's `meta.chapters` equals its Latin chapter count; every chapter has one `HAS_CHAPTER` edge and every verse one `HAS_VERSE` edge; every verse has one embedding and one search row; `corpus_meta.bible_numbering` is `clementine-1`.
7. The last verse of each damaged book begins with these words in the database (a fixed list, independent of the loader):
| Verse | Latin begins | English begins |
| --- | --- | --- |
| Gen 50:25 | mortuus est, expletis centum | And he died, being |
| Num 36:13 | Haec sunt mandata atque | These are the commandments |
| Deut 34:12 | et cunctam manum robustam, | And all the mighty |
| Jos 24:33 | Eleazar quoque filius Aaron | Eleazar also the son |
| Judic 21:24 | Filii quoque Israël reversi | The children of Israel |
| Ruth 4:22 | Obed genuit Isai, Isai | Obed begot Isai, Isai |
| 1Par 29:30 | universique regni ejus, et | And of all his |
| 2Esdr 13:31 | et in oblatione lignorum | And for the offering |
| Judith 16:31 | Dies autem victoriæ hujus | But the day of |
| Esth 16:24 | Omnis autem provincia et | And let every province |
| Ps 150:6 | Omnis spiritus laudet Dominum | let every spirit praise |
| Prov 31:31 | Date ei de fructu | Give her of the |
| Eccli 51:38 | Operamini opus vestrum ante | Work your work before |
| Is 66:24 | Et egredientur, et videbunt | And they shall go |
| Jer 52:34 | Et cibaria ejus, cibaria | And for his diet |
| Ezech 48:35 | Per circuitum, decem et | Its circumference was eighteen |
| Os 14:10 | Quis sapiens, et intelliget | Who is wise, and |
| Amos 9:15 | Et plantabo eos super | And I will plant |
| Mich 7:20 | Dabis veritatem Jacob, misericordiam | Thou wilt perform the |
| Zach 14:21 | Et erit omnis lebes | And every caldron in |
| 1Mach 16:24 | ecce haec scripta sunt | Behold, these are written |
| 2Mach 15:40 | Sicut enim vinum semper | For as it is |
| 1Cor 16:24 | Caritas mea cum omnibus | My charity be with |
| Jac 5:20 | scire debet quoniam qui | He must know that |
`bible:verify` runs in three places: at the end of `bible:rebuild` and of `npm run ingest` (the corpus is not written if it fails); in `scripts/sync-db.mjs` after the hash check, so that `predev`, `prestamp`, `prebuild` and `prebuild:vite` stop, and with them `build_all.sh` and the hosted workflow; and as `tests/bibleWhole.test.ts`, which runs the same function.

**L.51.10 Saved highlights, notes and links.** They store the key of a verse. Every Latin key that exists today keeps its text. An English highlight in a damaged book is on a key that will hold a different English verse, or no row at all. Nothing is deleted.
New `src/core/data/verseRelocation.ts` exports `relocateVerseAnchor(db, { nodeKey, quote, lang? })`, returning `{ nodeKey, status }`:
1. A key that does not begin `verse:` is returned unchanged with status `kept`.
2. `q` is `normalizeText(quote)` (the existing function in `src/core/text/normalize.ts`, also applied to every text it is compared with). If `q` is not empty and the row at `nodeKey` contains `q` in its normalized Latin or English (only in `lang` when it is given): `kept`.
3. Otherwise, if `q` is not empty, look through every row of the same book (new `CorpusDb.getBookVerses(book)`) for rows whose normalized text in that language (either language when `lang` is not given) contains `q`. Exactly one: its key, `moved`. More than one: the first one in the chapter named by `nodeKey` if there is one there, otherwise the first in the book: `moved`.
4. Otherwise (no quote, or the words are found nowhere because the old English wording differed): if the row at `nodeKey` exists, `unverified`; if not, the key of verse 1 of that chapter when the chapter exists, otherwise of chapter 1 verse 1, `unplaced`.
It is applied once, when the app has opened a corpus whose `corpus_meta.bible_numbering` is `clementine-1` and the local setting `sanctissimissa.bibleNumbering` is not yet that value; the setting is written when it finishes.
* Highlights (`src/core/annotations/store.ts`, storage key `sanctissimissa.annotations.v1`): first the whole stored value is copied to `sanctissimissa.annotations.v1.backup.bible-clementine-1`. For every highlight whose key begins `verse:`, with `lang` = `range.lang`: on `moved`, `nodeKey` becomes the new key, `relocatedFrom` (new optional field) keeps the old key, `quoteAlt` becomes the whole text of the new row in the other language, `rangeAlt` is removed, and `range` gets `line` 0 and the position of the exact quote in the new row's text, or is removed if the exact quote is not there. On `kept`, `range` is recomputed the same way only if the text at its stored position is no longer the quote. On `unverified` and `unplaced`, `range` and `rangeAlt` are removed, `relocatedFrom` keeps the old key, and new optional field `needsReview` is true. A highlight without a range stays in the list of notes with its quote and note and opens its verse, as it does today.
* Journal, homily, study and newsletter entries (`src/core/accompaniment/store.ts`, column `anchors`): the changed rows are first copied as JSON to local storage key `sanctissimissa.sidecar.backup.bible-clementine-1`. Each `verse:` anchor is passed through the function with the entry's `quote`; the anchor is replaced by the returned key and the entry is saved through the normal save, so the change travels to the reader's other devices.
* The list of notes (`src/ui/AnnotationIndex.tsx`) shows under a highlight with `relocatedFrom` and without `needsReview` exactly "Moved from <old reference> when the Bible text was repaired.", and with `needsReview` exactly "The Bible text was repaired. Please check that this highlight is on the right verse." The old reference is written as book title, chapter, colon, verse.
* Links (`#/verse/<Book>/<chapter>/<verse>` and every `onOpenKey` call in `src/App.tsx`): a verse that exists opens as today. A verse number that does not exist opens the chapter at its top; a chapter number that does not exist opens chapter 1 of the book. Links to Latin numbers keep working; no link is rewritten.

**L.51.11 What the reader sees afterwards.** All 1,334 chapters open in the Scripture reader, with the Latin and the English of the same verse side by side and no brackets in the Latin. The English reads as the standard Challoner Douay-Rheims throughout. Links from Mass and Office texts open the verse they cite. Haydock's notes stand beside the verse they explain. Search and "similar passages" cover every verse. C001 and C062 can be built whole by the existing per-work pipeline, unchanged, from the new rows. The Mass and Office texts are identical, byte for byte (L.51.8 step 6).

**L.51.12 Agreement with the other open drafts.**
* L.50 (PR 33) makes `src/core/text/wordPairs.json` from the approved corpus and stores the corpus SHA-256 in it. Its training pairs include the Bible rows, 3,375 of which are mismatched today. When L.51 is signed, the corpus of L.51.8 is made first and `scripts/build-word-pairs.mjs` is run on it; L.50's measured figures (62,059 line pairs, 24,882 word pairs, the hit rates) are measured again on that corpus before its CHECKLIST tasks are written. L.50's counts of "v." and "r." lines are in Mass and Office texts and do not change. If L.50 is built before L.51, the table is made again in the L.51 change.
* L.48 (PR 28) holds C001 and C062 as "edition not confirmed". After L.51 their edition is the one named in L.51.1 and they are whole; nothing in L.48's hold list or scripts changes.
* L.46, L.47 and L.49 do not read verse rows.

**Files (closed set).** New: `VENDORED/douay-rheims-challoner/pg1581.txt`, `VENDORED/douay-rheims-challoner/PROVENANCE.md`, `scripts/bible-sources.mjs`, `scripts/rebuild-bible-plane.mjs`, `scripts/verify-bible.mjs`, `src/core/data/verseRelocation.ts`, `tests/bibleSources.test.ts`, `tests/bibleWhole.test.ts`, `tests/verseRelocation.test.ts`. Deleted: `VENDORED/douay-rheims/` (whole folder). Changed: `scripts/ingest-bible.mjs`, `scripts/scripture.mjs`, `scripts/ingest-commentary.mjs`, `scripts/ingest-corpus.mjs`, `scripts/bootstrap-db.mjs`, `scripts/sync-db.mjs`, `package.json` (scripts `bible:rebuild`, `bible:verify`), `src/core/data/corpusDb.ts` (`getBookVerses`, the comment on `getChapter`), `src/core/annotations/store.ts`, `src/core/accompaniment/store.ts`, `src/App.tsx` (run the relocation once; the link rule), `src/ui/BibleView.tsx` and `src/ui/ScriptureMap.tsx` (no number for row 0), `src/ui/AnnotationIndex.tsx` (the two sentences), `src/core/ontology/parallels.ts` (comment only), `tests/bible.test.ts`, `tests/ingest.test.ts`, `tests/parallels.test.ts` (read `pairedBible()`), `VENDORED/vulgate-clementina/PROVENANCE.md` (a line recording the comparison with the project archive), `DOCS/MISSAL-DB-VERSIONS.md`, `DOCS/CORPUS-SCHEMA.md`, `build-input/missal.db.zst.*`. No new dependency. `scripts/library/triple_ingest.py` and every reader component not named here are unchanged.

**Acceptance.** `npm run bible:verify` passes on the rebuilt corpus and fails, naming the verse, in each of these trials on a scratch copy: one verse row deleted; the English of two neighbouring rows swapped; one chapter's rows deleted; one source file altered by one character. `tests/bibleSources.test.ts`: the counts of L.51.7; each of the 18 chapters of L.51.4 pairs as the table says (for example Psalm 115:1 "Alleluja. Credidi, propter quod locutus sum" with "I have believed, therefore have I spoken", Psalm 147:1 "Alleluja. Lauda, Jerusalem, Dominum" with "Alleluia. Praise the Lord, O Jerusalem", Psalm 9:22 "Ut quid, Domine, recessisti longe" with "Why, O Lord, hast thou retired afar off?", 1 Thessalonians 4:18 "Itaque consolamini invicem in verbis istis." with "Wherefore, comfort ye one another with these words."); Ruth 3:1, Ruth 4:1 ("Ascendit ergo Booz" with "Then Booz went up to the gate"), Judges 21:24 and Proverbs 31:31 exist in both languages; no Latin text contains `[`, `]`, `<` or `>`; the three rows numbered 0 exist and Ecclesiasticus 1:1 is "Omnis sapientia a Domino Deo est : et cum illo fuit semper, et est ante ævum." beside "All wisdom is from the Lord God, and hath been always with him, and is before all time."; `drToKey('Ps',115,10)` is `verse:Ps/115/1` and `drToKey('Gen',1,1)` is `verse:Gen/1/1`. `tests/verseRelocation.test.ts`: a highlight saved on `verse:Ruth/2/44` with the quote "Then Booz went up to the gate" moves to `verse:Ruth/4/1`; a Latin highlight on `verse:Ruth/2/5` is kept; a highlight on `verse:Ps/147/1` with the quote "Praise the Lord, O Jerusalem" is kept; a highlight on `verse:Ruth/2/50` with no quote and no existing row is placed on `verse:Ruth/2/1` and marked for review; a highlight with words found nowhere is kept and marked for review; the backup key holds the original value; a second run changes nothing. Fingerprint F is equal before and after the rebuild. In the built app: Ruth shows four chapter buttons and chapter 3 opens with 18 verses in both languages; the Scripture link of a Mass text that cites Proverbs 31 opens Proverbs 31.

### L.52 — Scanned books read without scanner notices, loose page numbers and repeated page headings; rights and completeness lines say what is on record (SM-SCAN-CLEAN-20261224)

Status: PROPOSED 2026-12-24, architecture only, awaiting operator signoff. No CHECKLIST row and no code exist for this section. Every rule below was tried on the real files first; the results are in L.52.6.

**L.52.0 What a reader would notice.**

- The books made from scans (Golden Manual, My Prayer Book, Holy Sacrifice of the Mass, the 15 Liturgical Year volumes, Spiritual Combat, Catechism of Trent) stop showing "Digitized by Google" between pages, loose page numbers in the middle of sentences, and the same page heading ("ADVENT.", "PASCHAL TIME.") repeated every page. Each heading is still shown once, where it begins.
- The Ascent of Mount Carmel opens with its Argument and the eight stanzas of the poem, and its Prologue starts at its first word. Today it starts in the middle of the Prologue's first sentence.
- The Raccolta starts at its title page and ends at the printer's line, without the scrambled cover and library pages.
- The work panel says what the rights record really is for that book, instead of the same "no complete rights clearance" sentence on 36 books.

**L.52.1 The cleaning rules (a closed set of four, plus two named file fixes).**

They apply to a register source of format `text`, in the pipeline's stage step, per file, before the reading text is built. The stored source file is never changed: it stays byte for byte as acquired. Only the reading text, the search text and the passages to embed are built from the cleaned lines.

Definitions used by every rule, so that two builds give one answer. The file is split into lines at the line-feed character only. Each line is read with leading and trailing whitespace removed (Python `str.strip()`); a line is "blank" when nothing is left. A line is "alone" when it is not blank and the line directly before it and the line directly after it are each blank or do not exist. The "words" of a line are its pieces between runs of whitespace (`str.split()`); every count in L.52.6 is in words. The "letters" of a line or word are its characters A to Z and a to z only, in upper case, everything else dropped. "Within N letter changes" is Levenshtein distance at most N between two letter strings: each insertion, deletion or substitution of one letter counts 1, and a swap of two neighbouring letters counts 2. Rules run in the order R1, R2, R3, R4; a line removed by an earlier rule is not considered by a later one, but it still counts as non-blank when deciding whether its neighbours are alone.

- R1, notice page. Take the first of the first 120 lines that, after every run of whitespace inside it is replaced by one space, contains "This is a digital copy of a book" (the files have two spaces between words). Remove every non-blank line from that line to the first line, among it and the 79 lines after it, that after removing every space character matches `https?:/+books\.[a-z]{6}\.com` without regard to case. If that end line is not found, remove nothing.
- R2, notice line. Remove a line that is alone, has at most 4 words, and meets one of these, tested on its letters as defined above: (a) the line's letters match `^.{0,2}GITI[SZ]EDBY` and number at most 22; (b) the letters of its last word that has any letters are within one letter change of GOOGLE, and the line's letters number at most 20; (c) the line's letters number 4 to 8, contain OO, begin with G, B, V, C or O, and are within two letter changes of GOOGLE, where, if the line's letters begin with BY, only their last six letters (or all of them when there are fewer than six) are compared with GOOGLE.
- R3, page number. Remove a line that is alone and is 1 to 4 digits, if either (a) another such line among the two before or two after it differs by 1 or 2 in the right direction and stands 15 to 400 non-blank lines away, or (b) it lies between two page numbers accepted by (a) that are at most 40 apart, and its value is strictly between theirs. Roman numerals are never removed (they are chapter numbers as often as page numbers).
- R4, repeated page heading. A heading candidate is a line that is alone, has at most 8 words and at least 4 letters, is either in capitals (at least 90 percent of its letters are upper case in the file) or in title case (at least two words that have letters; the first such word and every such word of four or more letters begin with an upper-case letter; the line's last character is not a comma, semicolon or colon), and whose nearest non-blank line above was removed by R2 or R3. Candidates are taken in file order. A candidate is removed only if its letters equal, or (when both have six or more letters) are within two letter changes of, the letters of one of the four candidates before it, whether those were removed or kept. So the first heading of every run stays in the book. The one risk, stated: a real section title that repeats at the top of a page within four pages of the same title would be shown once instead of twice. No prose can be removed by this rule.
- R5, Raccolta ends (file `theraccoltaorcol00unknuoft_djvu.txt` only). Remove every line before the first line that reads `THE RACCOLTA` and every line after the line `Letchworth: At the Arden Press`. That is 106 words of scrambled cover and library plate at the front and a few stray marks at the back.
- R6, Ascent of Mount Carmel opening (C037 `selected.txt` only). After the line `Prologue`, put the eleven words the file lacks, "The dark night, through which the soul passes, on its", in front of "way to the divine light". Before `Prologue`, insert the heading `Argument`, the Argument's one paragraph (95 words, beginning "The following stanzas are a summary of the doctrine" and ending "as the nature of my work requires.") and the eight five-line stanzas (beginning "In a dark night," and ending "Threw all my cares away."), taken from the 1906 T. Baker scan `TheAscentOfMountCarmel`. The exact text to insert is given in full in L.52.7. The rest of the file was compared with that scan: 92 percent of sampled six-word runs found, evenly across the book, and it ends where the treatise breaks off, so nothing else is missing.

**L.52.2 How we know nothing of the book is lost.**

Every removed or inserted line is written to a ledger kept beside the book (file, line number, rule, the line's exact text). Three checks run on every file and the build fails if any does:

1. Put the ledger's lines back into the cleaned text and the result must be the acquired file, byte for byte (same SHA-256).
2. Words kept plus words removed must equal the words in the acquired file, exactly.
3. No line removed by R2, R3 or R4 may be longer than 8 words, and those three rules together may not remove more than 3 percent of a file's words.

The ledger is readable in the web ingester per work: the count per rule, and the list of removed headings, so a wrongly removed heading can be seen.

**L.52.3 What is left after cleaning (checked on the cleaned text itself).**

- No "Digitized by Google" or "Google" line is left in any of the 20 files. A first version left about 30; the notice rule now catches them.
- About one repeated page heading in ten stays, where the scanner lost the page number above it: in volume 1 of The Liturgical Year 216 lines read exactly `ADVENT.`, of which 196 are removed and 20 stay; across the 15 volumes 104 lines read exactly `PASCHAL TIME.`, of which 100 are removed. (An earlier draft said 211 of 233; that counted misread spellings of the heading as well.) The rule errs towards leaving a heading in.
- The Golden Manual's page numbers are only about two thirds removed, because its numbering is irregular.
- Library stamps and bookplates near the title page stay.
- Scanner misspellings inside the text stay ("CHEISTMAS", "oar Lord"), and words split by a hyphen at a line end stay split. The better cure for these is a better scan, below.

**L.52.4 Better scans, and what an OCR program can do.**

Library scans of the same printing, with no Google page and no Google request, exist for three of the five Google-scanned works. Their text was fetched and checked: none contains the word Google.

| Work | On file now | Library scan to use instead |
|---|---|---|
| C059 Holy Sacrifice of the Mass | Google scan, 440,925 words | `holysacrificeofm00gihriala`, B. Herder 1902, University of California Libraries, 437,455 words |
| C058 My Prayer Book | Google scan, 191,657 words | `myprayerbookhapp0000lasa`, Benziger 1908, scanned by the Internet Archive, 181,623 words (shorter by 10,034 words; to be compared before it replaces anything) |
| C061 Liturgical Year, volumes 1 to 12 | Google scans (volume 2 already is not) | `liturgicalyear01gura` to `liturgicalyear12gura`, Dublin, J. Duffy, University of North Carolina. Volume 1 has 177,411 words against 176,835 on file. These are the Dublin printing, so each volume must be compared with the one on file before it replaces it. |
| C061 volumes 13 to 15 | Google scans | none found |
| C056 Golden Manual | Google scan | none found: the other 1850 copy on the Archive is also Google's |
| C042 Spiritual Combat | Google scan | none found: the other 1875 copies are also Google's |

About Google's request: the books are public domain. Google's first page in its files asks people to keep its watermark and to make non-commercial use of its scan files. That is a request about its scan, not a copyright in the book. For the works above with a library scan the question does not arise; for the Golden Manual, the Spiritual Combat and three Liturgical Year volumes it is Robin's call.

The Raccolta. An open OCR program, Tesseract 5.3, was installed on the cloud machine and tried on three pages of the 1910 scan. It reads the body text better than the text on file ("UNISHMENT, like a shadow, follows all sin", "ARY Immaculate Virgin, mirror of holy purity"), but it drops the ornamental first letter exactly as the Archive's text does: P of "Punishment", M of "Mary". So re-reading the pages does not bring the letters back. What would: a list of each prayer's missing first letter, each one confirmed against the page image, written into the design as a closed list like R6. That list does not exist yet; the book has several hundred prayers. Tesseract read a page in about 3 seconds on one core here, so re-reading all 462 page images is under half an hour; time is not the obstacle, the first letters are. The Raccolta stays waiting until that list is made.

**L.52.5 Rights wording.**

- In the register, each of the 36 rows that now reads "No complete rights clearance recorded; internal acquisition only, publication hold" gets one of four sentences built from what is on record for that book: "Public domain in the United States (Project Gutenberg record, checked 23 Dec 2026)."; "Public domain: edition published YEAR." with that edition's year; "Licensed CC BY 4.0: credit Andrew McAlorum." (C052 only); or "Held: " and the specific reason, for C043, C050, C064, C065 and C067 only.
- The register's completeness line gets the same treatment. Twenty-three rows now end "edition completeness and publication rights not yet verified" (C004, C005, C017 to C020, C023 to C031, C036, C046 to C048, C051, C053 to C055), which would contradict the new rights sentence shown right above it. Each becomes what was actually checked for that book: "Complete: whole Project Gutenberg text, N file(s), W words, checked against the catalogue entry 24 Dec 2026." with N and W taken from that book's package record. Two of the 23 say something else because the check found a fault: C031 "Not confirmed: the packaged file is not the recorded one." and C053 "Wrong: two different books are joined in one file." The three rows that read "existing canonical corpus coverage; edition completeness separately unverified" become: C003 "Complete: all four Gospels, compared with the 1841 Oxford volumes 24 Dec 2026."; C001 "Incomplete: about 1,000 verses missing in the app's Scripture data; under repair."; C002 "Not yet compared with a dated edition."
- The ingester's status line "Ready. Staged packages require completeness and rights review." becomes "Ready. The full text is staged privately; selling is switched on per edition in the store."
- The pipeline stops stamping every package "hold/internal-preparation" and writes the same sentence as the register.
- Nothing about selling changes: an edition is still sold only when it is switched on in the store.

**L.52.6 Trial on the real files (20 files, 3,753,414 words).**

All 20 passed checks 1 and 2 exactly. 55,384 words would be removed in all, 1.5 percent, none in a line longer than 8 words outside the notice page. The most removed from any one file is 2.3 percent.

| Work | Words | Notice page | Notice lines | Page numbers | Repeated headings | Notice lines left |
|---|---|---|---|---|---|---|
| C056 Golden Manual | 267,366 | 0 | 2,255 | 636 | 1,756 | 0 |
| C058 My Prayer Book | 191,657 | 504 | 1,646 | 221 | 1,541 | 0 |
| C059 Holy Sacrifice of the Mass | 440,925 | 0 | 2,322 | 586 | 2,543 | 0 |
| C042 Spiritual Combat | 71,889 | 502 | 0 | 0 | 0 | 0 |
| C021 Catechism of Trent | 239,616 | 0 | 0 | 65 | 183 | 0 |
| C061 Liturgical Year, 15 volumes | 2,541,961 | 7,056 (14 volumes) | 15,448 | 4,638 | 13,482 | 0 |

(Counts are words removed.)

Four faults found by the trials and fixed in the rules above: about 30 notice lines with damaged letters were missed; a tenth more repeated headings were missed where one page number was unreadable; a first version treated lone Roman numerals as page numbers, which would have deleted chapter numbers and single decorated capitals; and a first version removed any short line after a page number, which would have deleted "Ibid." footnotes.

**L.52.7 Exact text inserted by R6** (read from page images 41 to 43 of the 1906 scan `TheAscentOfMountCarmel` with Tesseract 5.3 and compared with the Archive's own text of the same pages). The stanza numerals are I to VIII.

```
Argument

The following stanzas are a summary of the doctrine contained in this book of the Ascent of Mount Carmel. They also describe how we are to ascend to the summit of it, that is, to the high state of perfection, called here union of the soul with God. I place all the stanzas together, because that which I have to say is founded upon them. Thus the whole substance of my book may be comprehended at once. I shall also transcribe each stanza again, and each line separately, as the nature of my work requires.

Stanzas

I
In a dark night,
With anxious love inflamed,
O, happy lot!
Forth unobserved I went,
My house being now at rest.

II
In darkness and in safety,
By the secret ladder, disguised,
O, happy lot!
In darkness and concealment,
My house being now at rest.

III
In that happy night,
In secret, seen of none,
Seeing nought myself,
Without other light or guide
Save that which in my heart was burning.

IV
That light guided me
More surely than the noonday sun
To the place where He was waiting for me,
Whom I knew well,
And where none appeared.

V
O, guiding night;
O, night more lovely than the dawn;
O, night that hast united
The lover with His beloved,
And changed her into her love.

VI
On my flowery bosom,
Kept whole for Him alone,
There He reposed and slept;
And I caressed Him, and the waving
Of the cedars fanned Him.

VII
As His hair floated in the breeze
That blew from the turret,
He struck me on the neck
With His gentle hand,
And all sensation left me.

VIII
I continued in oblivion lost,
My head was resting on my love;
Lost to all things and myself,
And, amid the lilies forgotten,
Threw all my cares away.
```

The eleven words placed after the line `Prologue`: `The dark night, through which the soul passes, on its`.

**Files (when signed):** `scripts/library/triple_ingest.py` (rules R1 to R6, the ledger table `cleaning_ledger(source_id, line_no, rule, text)`, the three checks), `tools/pd-ingestor/lib.mjs` and `tools/pd-ingestor/index.html` (per-work ledger counts and removed-heading list; status sentence of L.52.5), `services/bookstore/acquisition/triple-source-register.json` (the `rights` and `sourceCompleteness` sentences of L.52.5 only). Replacing any acquired source with a scan named in L.52.4 is an operator decision per work and is not part of this section.

**Acceptance:** for each of the 20 files of L.52.6 the three checks of L.52.2 pass and the words removed per rule equal the table; no line of any cleaned text matches `Digitized by` or ends in a word within one letter of `Google`; C037's reading text begins with `Argument` and its Prologue begins `The dark night, through which the soul passes, on its way to the divine light`; no register row contains `No complete rights clearance recorded` or `not yet verified`.

### L.53 — The books register: one record per work, read and written by the PD Work Studio, its own Fetch and Stage steps, and the per-work pipeline; the operator's workbook goes in and comes out whole (SM-BOOKS-TRACKER-20261224)
**Metadata:** operator Robin; drafted 2026-12-24 Toronto; target master; baseline 935f21d; scope `tools/pd-ingestor/lib.mjs`, `tools/pd-ingestor/lib.d.mts`, `tools/pd-ingestor/server.mjs`, `tools/pd-ingestor/index.html`, `tools/pd-ingestor/README.md`, `scripts/library/triple_ingest.py`, one new module `scripts/library/tracker_record.py`, one new directory of records `services/bookstore/acquisition/tracker/`, and the operator's workbook committed where the operator put it, `tools/SanctissiMissa-Content-Acquisition-and-Archive-Register.xlsx`; read-only over `content/library/catalogue.seed.json`, `content/library/editions.json`, `services/bookstore/data/catalog.json`, `services/bookstore/acquisition/triple-source-register.json`, the per-work snapshot manifests and, where it exists, `services/bookstore/acquisition/source-holds.json` (L.48). Supplements L.27, L.33, L.35, L.39 and L.42. Independent of L.48 and L.52: it reads what they write when they are in force and changes neither. Changes no acquired file, no package, no catalogue, no store record and no customer app; puts nothing on sale and takes nothing off sale. **Status: PROPOSED (revision 2: the Studio's Fetch and Stage steps also write the record, L.53.6a), architecture only, awaiting operator signoff under the amendment-sequence gate; no checklist row and no code exist for it.** Numbered L.53 because L.46 to L.52 are held by open proposals.
**Operator request (2026-12-24, verbatim):** "I placed an xlsx in tools/ would you please adopt it as an interactive tracker  that is both used by the pd-importer as well as admin webui". Reading used here (revision 2, 2026-12-24): the repository has two things that bring a public-domain text in, and the operator is not asked to choose between them: both write to the tracker. They are the per-work pipeline `scripts/library/triple_ingest.py` (L.33) and the PD Work Studio's own `Fetch` and `Stage` steps (`POST /api/fetch-pd`, `POST /api/ingest` in `tools/pd-ingestor/server.mjs`, L.27, L.41). "admin webui" is the PD Work Studio page `tools/pd-ingestor/index.html`, the only admin web page in the repository.

**L.53.0 What the operator would notice.**
- The Studio gets a second view, `Tracker`: one row per book, all 68, with the workbook's own columns and status lists. Cells are edited in place, and the table sorts and filters.
- Beside the workbook's columns, each row shows what is true right now, worked out from the repository each time the page loads: source, files fetched, rights on record, held or not, reviewed, database, embeddings, store. Where the workbook says one thing and the repository shows another (today 54 books say "Not prepared" and have a database), the row says so and offers the correction.
- While the pipeline is working on a book, its row says which step and how far. A text fetched or staged with the Studio's own buttons shows on the book's row too, with when, from where and how much.
- The order a book moves in, each step leaving its mark on the same row: the workbook row; fetched (Studio `Fetch`, or files acquired into the register); built (pipeline stage phase: database, reader text, graph); embedded (pipeline embed phase); staged for the store (Studio `Stage`); then the operator's own columns, which no tool fills in, up to `Ready for release review`.
- `Export workbook` gives back the operator's own .xlsx: same sheets, widths, colours, lists, formulas and links, with the tracker's values in their cells. `Import workbook` takes an edited .xlsx back and shows every difference before anything is changed.

**L.53.1 Observed (2026-12-24, the workbook read in full; SHA-256 `835e35a579691b7041e58fa8fda3e56e90349150f0ff84ea0ca50dc6088acfe3`, 48,523 bytes, last saved by LibreOffice Calc).** Four visible sheets; no hidden sheet, row or column, no cell comment, no macro. `Catalogue`: table `CatalogueRegister` B8:AA76, 68 works C001 to C068 in rows 9 to 76, 26 columns; four counters in C5, E5, G5, I5; one `Next action` formula per row in column Z; list validation on L, Q, X and Y; one conditional format on Q; 73 links. `Sources`: table `SourcesRegister` B7:L84, 77 rows, one per catalogue source link, numbered per work in column D. `Packages`: table `PackageInventory` B7:V12, the five store editions. `Rights & workflow`: reference text only. The workbook states it is a snapshot of the repository at b182a0c taken 2026-12-20. Every hand-entered column is at its starting value: Rights status is `Review required` for 63 works and `Existing selection reviewed; full edition pending` for 5; Content status is `Not prepared` for 63 and `Partial selections` for 5; Download verification is `Not verified` and Operator publication decision is `Hold` for all 68; Rights documentation URL, Cleared territories, the three archive addresses, Live DB / index reference, Shared-host download URL and WooCommerce listing ID are empty for all 68; in `Sources`, columns J, K and L are empty for all 77 rows. The workbook therefore records no clearance; it is the form in which one is recorded. Against the repository at baseline: 62 works have acquired files, 4 are corpus works, 2 have nothing; 59 have a package; the catalogue seed holds no description, so column D exists only in the workbook.

**L.53.2 The record.** One file per work, `services/bookstore/acquisition/tracker/<catalogueId>.json`, UTF-8, two-space indented JSON with a final newline, keys in the order shown:
`{ "schemaVersion": 1, "catalogueId": "C017", "revision": <integer, +1 on every successful write>, "operator": { <field>: <entry> }, "sources": { "<source number>": { <field>: <entry> } }, "package": { <field>: <entry> }, "pipeline": { "claim": null | <claim>, "lastRun": null | <run>, "progress": null | <progress> }, "studio": { "working": null | <working>, "lastFetch": null | <fetch>, "lastStage": null | <stage> } }`.
An `<entry>` is `{ "value": <string>, "at": <UTC time YYYY-MM-DDTHH:MM:SSZ>, "by": "studio" | "workbook-import" }`. A field that was never set has no key. An emptied field keeps its entry with `"value": ""`. A work with no file is read as that shape with `revision` 0, empty objects and every `pipeline` and `studio` key `null`; the file is created by its first write. One file per work so that two writers on different works never meet and a Git merge of two machines' work touches different files.
**Stored fields (closed sets; the letter is the workbook column the field is read from and written to).** `operator`, sheet `Catalogue`, row of that catalogue ID: `description` D; `licensingRationale` K; `rightsStatus` L; `rightsDocumentationUrl` M; `clearedTerritories` N; `editionNotes` P; `contentStatus` Q; `evernoteArchiveUrl` R; `zightArchiveUrl` S; `otherArchiveUrl` T; `liveIndexReference` U; `sharedHostDownloadUrl` W; `downloadVerification` X; `publicationDecision` Y; `wooCommerceListingId` AA. `sources`, sheet `Sources`, the row whose column B is the catalogue ID and column D the source number: `acquiredFileOrArchiveUrl` J; `licenceEvidenceUrl` K; `verificationDate` L. `package`, sheet `Packages`, the row whose column B is the catalogue ID: `textCompleteness` R; `liveDelivery` S; `replacementFullEditionUrl` T; `sharedHostFileUrl` U; `archiveChecksumUrl` V.
**Allowed values.** `rightsStatus`: `Review required`, `Existing selection reviewed; full edition pending`, `Cleared`, `Not cleared`. `contentStatus`: `Not prepared`, `Source acquired`, `Preparing`, `Partial selections`, `Complete pending QA`, `Complete verified`. `downloadVerification`: `Not verified`, `Verified`, `Failed`. `publicationDecision`: `Hold`, `Approved`. These are the workbook's own four lists, in its order. `verificationDate` is empty or `YYYY-MM-DD`. Every other field is free text of at most 2,000 characters, stored exactly as typed except that leading and trailing whitespace is removed.
**Not stored, because another record already owns it:** title, author, category, work ID, primary source URL, source notes and evidence code (workbook columns C, E, F, G, H, I, J) come from `catalogue.seed.json`; edition ID and existing package (O, V) from `editions.json`. The tracker shows them from those records and never writes those workbook cells. `Next action` (Z) is worked out (L.53.4).
**What the two decision fields do.** `rightsStatus` and `publicationDecision` are the operator's record. No tool sets them: the pipeline never writes `operator`, the Studio's Fetch and Stage steps never write `operator`, and the Studio writes them only from an edit or an import the operator made. They switch nothing: selling stays governed by the full-text review bound to a package digest (L.35.2, L.35.3) and the per-edition rights flag. `Approved` here does not publish a book, and `Hold` here stops no acquisition, ingestion or embedding (L.39).

**L.53.3 Live columns (worked out on every load; never stored; closed set of eight, each one fixed sentence).**
1. `Source`: `<evidence code> · <host of sourceUrls[0]>`, followed by ` (+<n> more)` when the catalogue lists more than one link. The evidence code is the catalogue's `PG`, `ED` or `LEAD`.
2. `Fetched`, from the register row's `status` and `sources`: `corpus` gives `In the app's own corpus`; `acquired` gives `<n> file(s), <size>` with the summed `bytes` shown as whole KB below 1 MB and as MB with one decimal from there; `missing` gives `Nothing acquired`; no row gives `Not in the register`.
3. `Rights on record`: the register row's `rights` sentence exactly as written (the sentence L.52 corrects), then ` · <n> evidence link(s)` when `rightsEvidence` is a non-empty list; the detail panel lists each entry's `statement`, `checkedDate` and address. No row gives `Nothing recorded`.
4. `Held`: `Held: <reason>` when `source-holds.json` has a hold with this catalogue ID and `repositoryPath: null`; `<n> file(s) held` when it has only file holds for the work; `No` otherwise. When the file does not exist the column reads `No hold list` for every work.
5. `Reviewed`, from `services/bookstore/data/catalog.json`: no edition with this catalogue ID gives `No edition`; an edition whose `fullTextReviewedSha256` equals its `sha256` gives `Full text reviewed`; any other edition gives `Excerpt, not reviewed`.
6. `Database`, from the L.42 package state (`loadIngestionState`): `<text_blocks> passages · built <date of updatedAt>`; no package gives `None`.
7. `Embeddings`: `<embeddings> of <embedding_inputs>`; equal and above zero gives `All <n>`; no package gives `None`.
8. `Store`: `Not in the store` when there is no edition; `Free edition <editionId>` or `Paid edition <editionId>`, each followed by `, selling not possible: full text not reviewed` unless column 5 is `Full text reviewed`.
**Behind the repository.** A row carries a notice when its stored `contentStatus` is contradicted: `Not prepared` while column 2 is `In the app's own corpus` or `<n> file(s), …` gives `The repository has the files. Set to "Source acquired"?`; `Not prepared` or `Source acquired` while column 6 is not `None` gives `A database exists. Set to "Preparing"?`. The notice has one button that makes exactly that edit. The tracker never sets `Complete pending QA`, `Complete verified`, any rights value or any decision by itself and offers no button for them. Measured at baseline: 61 works get a notice (the 66 with files or corpus text, less the five store editions, whose status is `Partial selections`); 54 of them get the second.

**L.53.4 Next action (the workbook's column Z, same rule, same seven sentences).** With L, M, N, Q, R, S, T, U, W, X, Y, AA the stored values of those columns: if Q is not `Complete verified` or L is not `Cleared`: `Complete text / rights review`; else if M or N is empty: `Record rights evidence / territories`; else if R, S and T are all empty: `Archive source`; else if U is empty: `Record live index`; else if W is empty or X is not `Verified`: `Verify shared-host delivery`; else if Y is not `Approved` or AA is empty: `Woo listing / operator approval`; else `Ready for release review`. The four counters: works = 68 rows with a catalogue ID; existing selections = rows with Q `Partial selections`; complete verified = rows with Q `Complete verified`; publication approved = rows with Y `Approved`.

**L.53.5 One way to write a record, used by both tools.** `withTrackerRecord(repoRoot, catalogueId, mutate, tool)` in `lib.mjs` and `with_record(tracker_dir, catalogue_id, mutate, tool)` in `tracker_record.py` do the same steps: (1) create `tracker/<catalogueId>.lock` with exclusive create (`wx` in Node, `O_CREAT|O_EXCL` in Python) containing `{ "tool", "host", "pid", "at" }`; if it exists, wait 50 ms and try again; a lock whose modification time is more than 30 seconds old is deleted and retried; after 5 seconds without the lock, fail with `Record <id> is busy; try again`; (2) read the record, or the empty shape; (3) call `mutate(record)`; if it returns `false`, write nothing; otherwise add 1 to `revision`, write `tracker/<catalogueId>.json.tmp-<pid>` and rename it over the record; (4) delete the lock, also on failure. The lock is held only for those steps. Each writer changes only its own part: the Studio's tracker edits and imports `operator`, `sources`, `package`; the Studio's Fetch and Stage steps `studio` (L.53.6a); the pipeline `pipeline`. `*.lock` and `*.tmp-*` under `tracker/` are added to `.gitignore`.
**Two edits of the same cell.** An edit names the value the page was showing (`was`) and the new value. Under the lock the Studio compares `was` with the stored value (a missing entry counts as the empty string): equal, the edit is applied; different, nothing is written and the answer is 409 with the stored entry. The page then shows, in the cell, `Changed to "<stored value>" at <time> while you were editing.` with the buttons `Keep theirs` and `Use mine`; `Use mine` sends the edit again with `was` set to the stored value. Because the comparison is per field, the pipeline's progress writes never refuse an operator edit, and two people editing different cells of one book both succeed.
**Tried 2026-12-24 with throwaway Node and Python writers on one record, two processes of each, 400 writes each, all at once:** all 800 pipeline writes were kept (`progress.done` = 800); of 800 Studio edits 797 applied and 3 were refused as conflicts, and the stored counter read 797; no write was lost and no file was left half written.
**Two machines.** A record travels between machines only by commit. Different works never conflict. If two machines changed the same work, Git reports the conflict on that one file and the operator's side is kept for `operator`, `sources` and `package`; the L.48 rule that one work is embedded by one machine at a time is unchanged.

**L.53.6 What the pipeline writes (`scripts/library/triple_ingest.py`, `scripts/library/tracker_record.py`).** New option `--tracker <directory>`, default `<--processed parent>/tracker`. For each selected work, in every phase the script has:
- Before the work: under the lock, if `pipeline.claim` exists, was set by another process (`host` or `pid` differs), and its `beat` is less than 30 minutes old, the work is skipped and the script prints `<id> is being worked on by <host> (<phase>, since <since>); skipped`. Otherwise it writes `claim` = `{ "phase", "host", "pid", "since", "beat" }` with `since` and `beat` the present time and sets `progress` to `null`. New option `--take-over` ignores a live claim.
- During the work: `beat` is rewritten, and in the embed phase `progress` = `{ "done": <vectors stored>, "total": <embedding inputs>, "at": <time> }`, at most once every 30 seconds and after each source file in the stage phase.
- After the work: `claim` and `progress` become `null` and `lastRun` = `{ "phase", "host", "startedAt", "finishedAt", "outcome", "counts", "sqliteSha256", "error" }`. `outcome` is from the closed set `built`, `embedded`, `budget-reached`, `no-verified-source`, `held`, `failed`; `counts` is the manifest's `counts` object or `null`; `error` is the exception text for `failed`, otherwise `null`.
- A tracker write that fails does not fail the work: the script prints `<id> tracker not updated: <reason>` and continues. The pipeline reads nothing else from the record and never reads or writes the workbook.

**L.53.6a What the Studio's Fetch and Stage steps write (`server.mjs`, through `withTrackerRecord`).** The page sends the selected work with both requests: `POST /api/fetch-pd` gains the optional body field `workId` (the catalogue's `id`, as `/api/ingest` already takes); the tracker record is that work's `catalogueId`. A fetch sent without `workId`, a `workId` that is not in the catalogue, and every `dryRun` request write nothing.
- Fetch, after `fetchPublicDomainText` returns: `studio.lastFetch` = `{ "at", "outcome": "fetched", "sourceUrl", "resolvedUrl", "sha256", "bytes", "error": null }` from the result's `sourceUrl`, `url`, `sha256` and `byteLength`. When it throws: `{ "at", "outcome": "failed", "sourceUrl": <the address asked for>, "resolvedUrl": null, "sha256": null, "bytes": null, "error": <the message> }`.
- Stage (`/api/ingest` with `dryRun` false), before the transform: `studio.working` = `{ "step": "stage", "host", "pid", "since", "beat", "done": null, "total": null }`. When embeddings are asked for, after each batch of 16: `beat` is rewritten and `done` = vectors so far, `total` = text blocks.
- Stage, after `writeIngestedPackage` returns: `studio.working` = `null` and `studio.lastStage` = `{ "at", "outcome": "staged", "editionId", "sourceSha256", "packageSha256", "bytes", "sections", "blocks", "embeddings", "error": null }` from the package's `editionId`, the source text's SHA-256, the package's `sha256` and `byteLength`, the section and block counts the route already answers with, and the vector count or 0. When any step throws: `studio.working` = `null` and `lastStage` = the same keys with `"outcome": "failed"`, `editionId`, `sourceSha256`, `packageSha256`, `bytes`, `sections`, `blocks`, `embeddings` each the value reached or `null`, and `error` the message.
- A tracker write that fails does not fail the fetch or the staging: the answer gains `trackerNote: "<id> tracker not updated: <reason>"` and the page shows it under the result line. The answers of both routes are otherwise unchanged.
- The Studio's steps and the pipeline do not claim against each other: they write different outputs (the outbox edition, L.35; the per-work database, L.33), so a book may be staged in the Studio while the pipeline embeds it, and each shows on the row.
- Nothing here sets `contentStatus`; the `Behind the repository` notice (L.53.3) gains one case, checked after the other two: `Not prepared` while `studio.lastFetch.outcome` is `fetched` gives `A text was fetched in the Studio. Set to "Source acquired"?`.

**L.53.7 Studio functions and routes (`lib.mjs`, `lib.d.mts`, `server.mjs`).** New exports: `withTrackerRecord` (L.53.5); `loadTracker(repoRoot)`; `editTrackerField(repoRoot, edit)`; `nextAction(stored)` (L.53.4); `readWorkbook(bytes)`; `diffWorkbook(repoRoot, bytes)`; `exportWorkbook(repoRoot)`. Zero npm dependencies stays true (L.27): the workbook is read and written with `node:zlib` (`inflateRawSync`, `deflateRawSync`) and the Studio's own reading of the ZIP directory.
- `GET /api/tracker` returns `{ generatedAt, workbook: { present, sha256, bytes }, holdsRead, registerRead, works: [ { catalogueId, catalogue: { title, author, category, workId, sourceUrls, sourceNotes, evidence, editionId }, record, live: { source, fetched, rightsOnRecord, rightsEvidence, held, reviewed, database, embeddings, store }, behind: null | { message, field, value }, nextAction, sourceRows: [ { number, description, url, role } ], working: null | { phase, host, since, done, total } } ], counters: { works, existingSelections, completeVerified, publicationApproved } }`. `sourceRows` are the workbook's `Sources` rows of that work when the workbook is present, otherwise the catalogue's links numbered from 1. `working` is the record's pipeline `claim` with its `progress` when the `beat` is less than 30 minutes old; otherwise the record's `studio.working` as `{ phase: "studio stage", host, since, done, total }` when its `beat` is less than 30 minutes old; otherwise `null`. Each work also carries `studio: { lastFetch, lastStage }` as stored.
- `POST /api/tracker/edit` takes `{ catalogueId, scope: "operator" | "sources" | "package", sourceNumber, field, was, value }`. 400 `Unknown field <field>`, `"<value>" is not one of: <list>`, `Use a date as YYYY-MM-DD`, `At most 2000 characters`, or `Unknown work <id>`; 409 `{ error: "Changed since you loaded it", current }`; 200 `{ record, nextAction, counters }`.
- `GET /api/tracker/export.xlsx` answers the exported workbook as an attachment named `SanctissiMissa-Content-Acquisition-and-Archive-Register.xlsx`; 404 `The workbook is not at tools/SanctissiMissa-Content-Acquisition-and-Archive-Register.xlsx` when it is absent. Nothing is written to disk: the operator's file is never overwritten by the Studio.
- `POST /api/tracker/import/preview` takes the bytes of an .xlsx as the request body (at most 5 MB), or an empty body to read the workbook at its repository path, and returns `{ differences: [ { catalogueId, scope, sourceNumber, field, tracker, workbook } ], ignored: [ { cell, reason } ] }`. `ignored` lists cells that differ from the repository but are not stored fields (reason `comes from the catalogue`), values outside an allowed list (`not an allowed value`), and rows whose catalogue ID is unknown (`unknown work`). Nothing is changed.
- `POST /api/fetch-pd` and `POST /api/ingest` write the record as L.53.6a says.
- `POST /api/tracker/import/apply` takes `{ differences: [...] }`, the ones the operator ticked, and applies each as an edit with `was` = its `tracker` value and `by: "workbook-import"`; it answers `{ applied, conflicts: [...] }` and a conflict leaves that field as it is.

**L.53.8 The workbook comes back whole.** `exportWorkbook` opens the committed workbook, and for each stored field whose value differs from the cell's present value replaces only that cell: the cell keeps its style attribute and becomes an inline text cell, or an empty cell when the value is empty; a cell missing from its row is inserted in column order. For every `Next action` cell and the four counters it replaces the stored result with the value of L.53.4 and leaves the formula untouched. A cell holding a formula is never given a value. No row, column, sheet, table, style, width, list, conditional format, link or shared text is added, removed or rewritten, and every part of the file that holds no changed cell is copied as its original compressed bytes. An address typed into the tracker is written as text; every existing link stays a link.
**Tried 2026-12-24 on the real workbook with a throwaway copy of this rule:** exported with no edits, all 20 parts of the file are byte-identical to the original. With 47 cells changed on three sheets (every branch of the Next action rule, a value emptied, text with line breaks, `&`, `<`, quotation marks, Greek and Chinese), all 3,479 cells of the four sheets were compared with the original through an independent reader: the changed cells hold the new values, every other cell's value, style and link is unchanged, and table ranges, the four lists, the conditional format, column widths, row heights, frozen panes and dimensions are equal. LibreOffice 24 opened the result and, with the stored formula results deleted so that it had to calculate them, produced the same Next action for all 68 rows and the same four counters as L.53.4.
**Import** reads the same cells through `readWorkbook` (shared text, inline text and formula results) and compares them with the stored fields; an empty cell and a missing entry are equal. The first import is part of adopting the workbook: the implementation commits the workbook unchanged and the 68 records produced by importing it, each entry `by: "workbook-import"` with `at` `2026-12-20T00:00:00Z`, the workbook's own snapshot date. A work added to the catalogue later has no workbook row: it is edited in the tracker and listed by export under `not in the workbook`; adding rows to the workbook stays a hand edit by the operator.

**L.53.9 The page (`tools/pd-ingestor/index.html`).** The header gains two buttons, `Works` (the present three-pane view, unchanged) and `Tracker`; the choice is kept in the address as `#works` or `#tracker`. The Tracker view:
- A line of counters: `Works 68 · Existing selections <n> · Complete verified <n> · Publication approved <n>`, then `Behind the repository <n>` when above zero.
- Controls: a search box (matches catalogue ID, title, author, case-insensitive); one filter list each for Rights status, Content status, Next action and Category, each with `All` first; a tick box `Only rows behind the repository`; `Export workbook`; `Import workbook`.
- A table, one row per work, with a fixed first column `ID` and `Title`, then in this order: `Next action`, `Rights status`, `Content status`, `Decision`, `Source`, `Fetched`, `Rights on record`, `Held`, `Reviewed`, `Database`, `Embeddings`, `Store`, `Download check`. Clicking a column heading sorts by it, clicking again reverses; the default order is catalogue ID. The four list fields are edited with a drop-down in the cell and saved on change. Stored cells and live cells are told apart by a heading band: `From the workbook (you edit these)` and `From the repository (worked out now)`.
- Clicking a row opens its detail panel: the description and every other stored text field as an editable box saved on leaving the box; the source rows with their three fields; the package fields when the work has a store edition; the live facts in full, with each rights evidence link; the last pipeline run; the last Studio fetch (`Fetched in the Studio <date>: <bytes> from <host of resolvedUrl>` or `Studio fetch failed <date>: <error>`) and the last Studio staging (`Staged in the Studio <date>: edition <editionId>, <sections> sections, <blocks> passages` or `Studio staging failed <date>: <error>`); and the button `Open in Works`, which selects that work in the Works view.
- A row whose `working` is set shows `<phase>: <done> of <total>` (or the phase alone) in place of its Embeddings cell. While the Tracker view is visible the page asks `/api/tracker` again every 15 seconds and updates live cells and any stored cell that is not being edited.
- `Import workbook` opens a file chooser, shows the preview as a list `<ID> <column heading>: tracker "<a>" → workbook "<b>"` with a tick box per line, none ticked, and the buttons `Tick all` and `Apply ticked`; the ignored cells are listed beneath with their reasons.
- The reference sheet `Rights & workflow` is not copied into the page; a link `What the codes and steps mean` names that sheet of the exported workbook.

**Not changed by this section:** which source is right, held or cleaned (L.48, L.52); what is sold (L.35.2, L.35.3); the Works view; the register; any package. The tracker does not fetch store state from any outside service.
**Files (when signed):** the eight named in Metadata plus `.gitignore` and the 68 initial records.
**Acceptance:** the Studio run on the repository shows 68 rows whose stored cells equal the workbook's cells; the counters read 68, 5, 0, 0; filtering Content status to `Partial selections` shows C002, C004, C031, C032, C052; `Only rows behind the repository` shows the works of L.53.3 and pressing the button on one changes its Content status and removes its notice; an edit of the same cell from two pages gives the second page the `Changed to` line; `Export workbook` with no edit made gives a file whose 20 parts equal the original's, and after edits gives a file in which exactly the edited cells differ and which LibreOffice opens with the Next action and counters of L.53.4; importing that file back shows no difference; pressing `Fetch` and then `Stage` in the Works view for one work leaves `studio.lastFetch` and `studio.lastStage` with the bytes, checksums and counts the page reported, shows both lines in that work's detail panel, and a dry run leaves the record untouched; a stage run and an embed run of one work with `--tracker` show the work as `working` on the page within 15 seconds and leave `lastRun` with the matching `outcome` and counts, and a second run of the same work started meanwhile prints the `is being worked on` line.

**L.53.10 One click takes a book through every step, and the steps are drawn, not written (revision 3; SM-BOOKS-ONECLICK-20261224).**
**Status: PROPOSED, revision 3, architecture only. L.53.0 to L.53.9 above are the signed revision 2 and are not edited by this point; where the two differ, L.53.10 replaces only what it names. No checklist row and no code exist for L.53.10.**
**Operator request (2026-12-24, 15:53:37Z, message `cmsg_01U9z57wYkjnXgNBFGRskVVxT1JvATcGfcVu3arPusaT97`, verbatim, quoting the six steps):** "this all must be a one-clickable process and with 6 steps, it has to be visually laid out, not verbally its overwhelming" and "Ok proceed to completion as I said I'm exhausted and ned to rest mym ind a bit".

**1. The strip.** Each row carries six joined marks in this order, named once, in the column heading and nowhere on the row: `Row`, `Fetched`, `Built`, `Embedded`, `Staged`, `Yours`. A mark's state is from the closed set `done` (filled, tick), `to do` (hollow), `running` (ring that fills with `done / total`, turning when there is no total), `stopped` (filled in the warning colour, exclamation mark), `not needed` (dash). State is told by shape as well as colour. The only words a row shows are, while running, the count (`300 / 558`), and, when stopped, one reason from point 5. Resting the pointer on a mark, or focusing it, names the step and its state; a screen reader gets the same words.
**2. What fills each mark (worked out on load, never stored, except running and stopped).** `Row`: always `done`. `Fetched`: `done` when the register says `corpus`, or when `listAcquiredSources` (L.48) gives at least one eligible file. `Built`: `done` when the work has a package (L.42) whose recorded sources are the eligible files' checksums. `Embedded`: `done` when that package's vectors equal its inputs and are above zero. `Staged`: `done` when an outbox edition's `review.json` has the `sourceSha256` that `loadAcquiredText` gives for all the work's eligible files; `not needed` for corpus works, for works whose register rows are Latin, and for works above the Studio's 12 MB limit, which the per-work database delivers. `Yours`: a ring filled to the place of the row's Next action among the seven of L.53.4 (first = empty, `Ready for release review` = `done`); no tool ever fills it.
**3. The view.** The Tracker opens with four columns only: `ID and title`, the strip, the `Run` button, and the row's own menu to open its detail panel by clicking the row. A button `Show all columns` adds the columns of L.53.9 to their right and `Show steps only` removes them; the choice is remembered in the browser. The counters, the filters, the workbook buttons and the `Behind the repository` notices show only with all columns; the steps view keeps the search box, and going back to it clears the filters.
**4. The button.** `Run` starts the book at its first mark that is neither `done` nor `not needed` and carries on by itself through `Staged`. While it runs the button reads `Stop`; after a stop it reads `Run` again and the same click carries on from the step that stopped, because each step starts from what is on disk. A book with nothing left to run shows no button. Pressing `Run` on several books queues them; one book runs at a time, and a queued book's button reads `Queued` (pressing it takes the book out of the queue).
**5. The steps, in order, run by the Studio's server (`runWork(repoRoot, catalogueId)`, new export of `lib.mjs`).** Programs are started with a fixed argument list and no shell, `python3 scripts/library/triple_ingest.py --manifest services/bookstore/acquisition/triple-source-register.json --root . --processed services/bookstore/acquisition/processed --corpus assets/missal.db --ids <id>` plus the phase named below; the catalogue ID is accepted only when it is in the catalogue. When `assets/missal.db` is absent the Studio first runs `node scripts/sync-db.mjs`, which rebuilds it from the committed parts and checks its SHA-256. **Found while trying this on the register:** 50 of its 296 source rows have no usable `path` (41 begin `source/` and 8 begin `inbox/`, neither found from the repository root; C067 has none), while all 296 carry a `repositoryPath` that does; C004 is one of them. The L.48 implementation of `triple_ingest.py` takes such a file from its `repositoryPath`; the run relies on that and this point changes nothing in `source_path`. The package identity is made from the checksums, so no package changes identity by this.
- *Fetched.* A work under a whole-work hold stops with `Held`. Eligible files present: done. A register file missing from disk whose `retrievedUrl` passes `assertSafePublicDomainUrl` is fetched and kept only when its SHA-256 equals the register's. Otherwise stops with `No usable source`. The run never adopts an address or a file that is not in the register: a new source is the operator's decision (L.48).
- *Built.* `--phase restore`, then `--phase stage`. Both do nothing when the package is already current.
- *Embedded.* When no embedding server answers at the pipeline's endpoint with a receipt that passes `verify_runtime`, the Studio starts `scripts/library/cpu_embedder.py prepare` (which uses the model already in the shared `mba.robin` folder when it is there) and then `serve`, and closes at the end of the queue only a server it started itself. Then `--phase embed`, then `--phase snapshot`.
- *Staged.* Skipped when `not needed`. Otherwise `loadAcquiredText` for all eligible files, `transformTextToEdition`, `writeIngestedPackage`, with the register's `rights` and `sourceUrl` as provenance and the L.48 word count check. **This is the one point that differs from L.48 point 4:** the run cannot have looked at the text, so it does not claim to. It writes `identityConfirmed: false`, `startedBy: "one-click run"` and the list of `findForeignMaterial` kinds into `review.json`, and it is not refused for that. `/api/ingest` keeps both of its checks unchanged. Staging stays internal: the text review bound to the package digest (L.35.2, L.35.3) is still needed before anything can be published or sold.
Reasons a row may show when stopped (closed set): `Held`, `No usable source`, `Checksum differs`, `Busy on another computer`, `Model not available`, `zstd not installed`, `Word count differs`, `Stopped by you`, `Studio was closed`, `Failed`. The detail panel shows the program's last error line beneath.
**6. The record and routes.** The record's `studio` part gains `run`: `null` or `{ "state": "queued" | "running" | "stopped", "step": "fetched" | "built" | "embedded" | "staged", "reason", "detail", "host", "since", "beat" }`; it is set to `null` when the run completes. A `running` entry whose `beat` is more than 30 minutes old, or whose Studio is this one and is not running it, reads as `stopped` with `Studio was closed`. `POST /api/tracker/run` takes `{ catalogueId }` and answers 202 with the row; `POST /api/tracker/stop` takes `{ catalogueId }`, ends the program the Studio started for that book and no other, and loses at most one embedding batch. While a run is active the page asks `/api/tracker` every 2 seconds instead of 15. The pipeline's own claim (L.53.6) still protects a book that another computer is working on: `Busy on another computer`.
**7. What the click never does.** It never writes `operator`, `sources` or `package`; never sets a rights value, a decision or `rightsReviewed`; never removes or adds a hold; never publishes, sells, commits or pushes.
**Files:** those of L.53 only.
**Acceptance:** on a scratch copy of the repository, one press on a book with files and no package ends with four filled marks from `Fetched` to `Staged` and an unchanged `operator` part; pressing `Stop` during embedding and then `Run` finishes with the same vector count as an unbroken run; stopping the Studio during a run shows `Studio was closed` after a restart and one press finishes it; C043 stops at `Fetched` with `Held`, C066 with `No usable source`; C001 and C062 show `Staged` as not needed; two books pressed together run one after the other; `git status` shows no change outside `services/bookstore/acquisition/{tracker,processed,outbox}` and the aggregate receipt; with a screen reader the strip of one row is read as six named states; at 390 px wide a row shows its title, strip and button without sideways scrolling.

### L.54 — Hovering a word lights it, and the matching phrase in the other language (SM-HOVER-PHRASES-20261224)

**Metadata:** owner/operator Robin; drafted 2026-12-24 Toronto; canonical repository rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05, master at 935f21d. **Status: DRAFT, awaiting operator signoff. Until DOCS/ARCHITECTURE-SIGNOFF.md records it, no CHECKLIST task and no code may cite this section.** Precipitating request, operator, 2026-12-24: "on mouseover would you please highlight the word that is mouseovered, snap to word, and highlight the corresponding other-language word, sometimes whole phrase, whichever, it's approximately okay (and long-press on android, you can show in the context menu that pops up)", in both directions; and, after trying the preview, "I wonder if the hovering should include the verb".

**Order of building.** This section adds to L.50 and uses its word table, its word rule and its links. It is built after L.51 (the Bible verses) and L.50, once the word table has been made again from the repaired corpus. Where it differs from L.50, L.44.3 or the older hover behaviour, it says so.

**L.54.1 What the reader sees.** It holds wherever `SectionReader` shows both languages: Missal, Office, Scripture, Mass Reference and Library.

| Part | Drawn | When |
|---|---|---|
| The word under the mouse | strong | always, whole word |
| The phrase that word belongs to, same language | soft | when the line has a partner line |
| The matching phrase in the other language | soft | the same |
| The exact counterpart word in the other language | strong | only when L.50.4 links the two words and the counterpart lies inside the matching phrase |

The phrase is always lit, not only when the single word is unknown, because the phrase carries the verb and makes sense on its own. In Ruth 2:1, hovering "viro" lights "Erat autem viro Elimelech consanguineus" and "Now her husband Elimelech had a kinsman" softly, and "viro" and "husband" strongly. Hovering "had" lights the same two phrases, with "had" strong and no strong word in the Latin.

A link of L.50.4 that points outside the matching phrase is not used here: two such links occurred in the sample of L.54.4 and both were wrong. In the whole corpus about 3.5 in 100 links are set aside this way. Selections keep L.50.4 unchanged.

**L.54.2 The phrases of a line.** New `src/core/text/phrases.ts`:

```ts
export interface PhrasePair { latin: { start: number; end: number }; english: { start: number; end: number } }
export function* phraseSteps(pairs: WordPairs, latin: string, english: string): Generator<void, PhrasePair[], void>
export function splitPhrases(pairs: WordPairs, latin: string, english: string): PhrasePair[]
export interface PhraseHit {
  lang: 'latin' | 'english'; line: number;
  word: { start: number; end: number };
  phrase: { start: number; end: number } | null;
  otherPhrase: { start: number; end: number } | null;
  otherWord: { start: number; end: number } | null;
}
export function phraseHit(pairs: WordPairs | null, phrases: PhrasePair[] | null, latin: string | null, english: string | null, lang: 'latin' | 'english', line: number, offset: number): PhraseHit | null
```

`WordPairs` is the type `loadWordPairs()` of L.50.4 resolves to. All positions count characters of the stored line. `splitPhrases` runs `phraseSteps` to its end. `phraseHit` returns null when no word of L.50.4 stands at `offset`; with `phrases` null or empty it returns the word alone and three nulls. The partner of a line is the line with the same index in the other language, as in `alignPhrase`.

*Words and evidence.* Words are those of L.50.4, `n` in the Latin line and `m` in the English one. If `n` or `m` is 0 there are no phrases. For Latin word `i` and English word `j`, let `v` be their score in the table divided by 100, or 0 when they have none. The evidence `w(i, j)` is 0 when either contains a digit or `j` is "the", "a" or "an"; otherwise `0.5 + v` when L.50.4 links `i` with `j`; 0 when it links `i` with another word; and `0.5 × v` when it links `i` with none.

*Splitting.* Both lines are cut, in order, into the same number of phrases. Phrase number `k` of one line belongs to phrase number `k` of the other; no phrase is empty; every word is in exactly one. A phrase has at most 10 Latin and 18 English words. A cut after Latin word `i` and English word `j` (counted from 1) is considered only when `floor(i·m/n − 60) ≤ j ≤ ceil(i·m/n + 60)`. Of all such divisions the one with the greatest total is taken, where the total is the sum over phrases of (a) and over the cuts between phrases of (b).

A *break* stands after a word when the text between it and the next word contains one of `. , ; : ! ? * † ( ) [ ] —`, or when it is the last word of the line. *Weight* of a word is 1, or ½ when it is in the small-word list of its language. `r` is the weight of the English line divided by the weight of the Latin line. For a phrase, `l` is its Latin weight, `e` its English weight divided by `r`, and `g` the sum of `w(i, j)` over all its Latin and English words.

(a) A phrase counts `g − 0.2 − 0.12 × |l − e| − 0.02 × l × e`, and then
- `− 0.8` when `g` is 0;
- `− 0.2` for each break inside it, that is, after any of its words but the last, counted in both languages;
- `− 0.3` for each language in which the line has a verb, the phrase has none, and the phrase is not closed off; closed off means that it begins at the start of the line or after a break, and ends at a break;
- `− 0.3` when it has a verb in exactly one of the two languages.

(b) A cut counts `+ 0.35` when a break stands there in both languages and `− 0.25` when in one only; and `− 0.35` for each language in which no break stands there and the word before the cut is in the small-word list.

*Small words.* Latin: `a ab ac ad ante apud atque aut contra cum de e et ex in inter ne nec neque non o per post pro propter quae quam quem qui quia quod sed sine sub super ut vel`. English: `a an and as at be but by for from her his in into is its my no nor not o of on or our shall that the their thy to unto upon was were who whom whose which will with your`.

*Order of the search.* The best total for each pair `(i, j)` is found for `i` ascending, then `j` ascending. For each, the earlier cut `(x, y)` is tried with `x` ascending from `max(0, i − 10)` and `y` ascending from `max(0, j − 18)`, and replaces the best so far only when it is greater by more than 1e-12. When no division meets the limits, the whole line is one phrase.

*Verbs.* `verbForms(pairs)` in the same file derives two sets from the table, once, when it has loaded. No list of verbs is stored.
1. A Latin form *looks like a verb* when it has at least 3 letters, ends in `t` or `tur` and is not one of `et ut at aut sicut velut sicuti caput sat dumtaxat prout tot quot quotquot aliquot licet scilicet videlicet amet nisut nihilominut david judit japhet nazareth`; or when it has more than 5 letters and ends in `isti`, `istis`, `erunt`, `imini`, `mini`, `bimus`, `abamus` or `ebamus`.
2. The *share* of a form in a set is the sum of its table scores with members of the set divided by the sum of all its scores.
3. English verbs are `am is are art was were wast wert be been being hath has have had hast hadst do did doth does didst dost shall shalt will wilt would wouldst should shouldst may mayest might can canst could let`, and every English form whose share in the Latin forms that look like verbs is at least 0.3.
4. Latin verbs are the forms that look like verbs, and every other Latin form outside the list in 1 whose share in the English verbs of 3 is at least 0.5.
5. Then every English form whose share in the Latin verbs of 4 is at least 0.6 is added, and after that every Latin form outside the list in 1 whose share in the enlarged English set is at least 0.6.

With the present table this gives 1,129 English and 5,331 Latin forms. A Latin form missing from the table that looks like a verb counts as one.

*Time.* Most lines take 2 ms, but some whole Gospels are stored as one line: the longest, 1,439 Latin and 1,994 English words, takes 1.7 s on the build machine. `phraseSteps` therefore yields after each Latin word `i`. The reader runs it in slices of at most 8 ms, the first at once and each next one by `setTimeout(0)`, so ordinary lines are ready in the first slice and a long one never blocks the page. Until it is ready the hovered word alone is lit, with the line band of today. Work on a line stops when the pointer goes to another line. Results are kept in a `Map` under `nodeKey|line` and dropped when that section's text changes or the reader closes.

**L.54.3 How it works in the reader.**

*Finding the word.* `SectionReader` takes the word from `wordRangeAtPoint` (L.50.5) and `lineInfoAt`. State changes only when the word changes. Between two words, or over punctuation, the last word of the same line and language stays lit, so nothing flickers. Over a verse number, a rubric, a heading, a hidden or speaker mark, or outside the text, nothing is lit. Leaving the reader clears it.

*Drawing.* Two new classes in `src/styles.css`: `.hover-phrase { background: color-mix(in srgb, var(--accent) 16%, transparent); }` and `.hover-word { background: color-mix(in srgb, var(--gold) 38%, transparent); box-shadow: inset 0 -2px 0 var(--gold); }`, both with `color: inherit` and no padding or margin, so the text does not move under the pointer. The line under the strong word means that it does not depend on colour alone. They are drawn on shaded verses too, where the line band is transparent today.

`renderLine` receives them as ranges. It first works out every other decoration of the line as ranges, the saved highlights found by position, those found by their words, and the inline rubrics, then cuts the text once at all boundaries. A piece keeps the elements it has today, and the hover classes sit on a `span` inside them. Saved highlights therefore stay visible under the hover, with their own colours, and rubrics keep their style.

*The line band.* The band over the whole line (`.xlate-echo`) is no longer drawn where a phrase is lit. It is drawn as today when there is no phrase result: before the table or the phrases are ready, and for a selection across lines.

*Selections win.* While the mouse button is down or text is selected, hovering lights nothing and the translation box is closed. For a selection within one line L.50.4 lights the matching words as designed, and this section adds the soft phrase beneath them in the other language: every phrase that contains a selected word, neighbours joined. So a selected word that has no link still shows its phrase. On the selected side nothing is drawn besides the browser's own selection.

*Listening.* On the line being read aloud nothing of the hover is drawn, and L.45.9 is unchanged. The other language's line may be lit.

*The translation box* (`.xlate-callout`) can today name a word that contradicts the text: for "nostro" it showed "lord". It now takes its content from the same `PhraseHit`: the hovered word in bold, and below it the matching phrase, with the strong counterpart in `<b>` when there is one. A phrase over 160 characters is cut after the last whole word before that and ends in "…"; the counterpart is never cut away, because the shown part then starts at the phrase's last word boundary at least 40 characters before it, preceded by "…". Without a matching phrase there is no box. In the interleaved layout its anchor is the whole pair (`.il-pair`) in place of the line, so it does not cover the lit counterpart. `wordEcho`, `WordEchoResult` and `echoCache` then have no use and are removed.

*Ordinary Form comparison (Mass Reference).* Both boxes hang on the same line and would overlap. When the comparison callout of L.44.3 is showing, the translation box is not shown; the words and phrases stay lit, so the translation can still be read. `SectionReader` gains `suppressCallout?: boolean`, default false, and `MassReferenceView` passes true while its callout is open. This replaces the sentence of L.44.3 that says both may be visible. Everything else about the comparison stays.

*Touch.* Touching a word lights the matching phrase and counterpart in the other language and shows the box until the finger is lifted, as the box does today. Nothing is drawn on the touched line itself, because redrawing it would break Android's selection. When the press becomes a long press, Android selects the word, the rule for selections applies, and our menu opens (L.46.5).

*The menu* (`.ctx-menu`), by long press, right-click or menu key: below the word, a second heading `<div className="sel sel-match" lang="la|en">` shows the matching phrase with the linked words in `<b>`, cut as in the box. For a selection within one line it shows the joined phrases of that selection. It is left out when there is no phrase, when the result is not ready as the menu opens, and for a selection across lines; it is never added later, so no entry moves under the finger. It is a heading and not a button. Its style is `.ctx-menu .sel-match { color: var(--menu-text); max-height: 110px; }`; the rest comes from `.ctx-menu .sel`. The menu is measured and placed with it, so it stays on the screen. "Compare with Ordinary Form" and the other entries keep their place and order. The menus on the Mass map are not changed.

*When the table cannot be loaded*, the hovered word is lit, the line band is drawn, and there is no box and no second heading; L.50.5 records the failure.

**L.54.4 How good it is.** The rule was set on other lines and on the hand-made pairs of the preview, not on the sample. 300 words were drawn by a fixed hash: 75 Latin and 75 English words from Mass and Office, and the same from the Bible books that L.51 does not repair. Claude read the lit phrase against both lines. "Right" means that it contains the word's translation, or, for a word with none of its own, that it translates the phrase the word stands in.

| Hovered word | Phrase right | Phrase wrong | Counterpart word lit | of these wrong |
|---|---|---|---|---|
| Latin, Mass and Office (75) | 72 | 3 | 40 | 0 |
| English, Mass and Office (75) | 75 | 0 | 39 | 1 |
| Latin, Bible (75) | 75 | 0 | 52 | 0 |
| English, Bible (75) | 75 | 0 | 29 | 0 |

So about 1 phrase in 100 is wrong. The three are loose translations: "verberatiónibus", whose counterpart "flagellations" is in the phrase before, "splendidíssimo" and "unum". The wrong counterpart word is "suffer", lit as "passiónis". The lit phrase has 6 words of the other language on average and 18 at most. In 34 of the 300 it is the whole line; those lines have 4 to 13 words. The sample was first read with an earlier setting of the rule; the 32 items that the final setting made shorter or different, or that had been wrong, were read again. No Latinist has checked the judgements.

The verb: 62 in 100 words stand in a phrase with a verb in both languages, 17 in one without a verb on either side, such as "homo potens", and 21 in one where a verb was recognised on one side only.

On the hand-made pairs of the preview (Ruth 2:1 to 2:4 and the Introit of 24 December) the lit phrase shares at least one word with the hand-made counterpart for all 128 Latin and 193 English words. Ruth 2:1 gives: "Erat autem viro Elimelech consanguineus" with "Now her husband Elimelech had a kinsman"; "homo potens" with "a powerful man"; "et magnarum opum" with "and very rich"; "nomine Booz" with "whose name was Booz". The present database has no English for this verse; L.51 supplies it.

The sample, `phrase-matching-sample.json` (SHA-256 `758e60c4734cbd89dd7cff26dde4a96edf976a7b4580e72d465a574ef0c66bc2`), and the phrases of the preview lines, `expected-phrases.json` (SHA-256 `f56c8d7bd2c76ce7c403ac211871e3207404f52fc74363bddb360f6909a9a837`), are kept in the project files and copied unchanged to `tests/fixtures/` when this section is built. Because L.51 changes the corpus and so the table, the 300 words are run again then. Every item whose phrase or counterpart changed is read again and recorded with its new verdict in `tests/fixtures/phrase-matching-sample-v2.json`. If more than 9 of the 300 phrases (3 in 100) are then wrong, building stops and the operator is told.

**Files:** new `src/core/text/phrases.ts`; `src/core/text/align.ts`, `src/ui/BilingualText.tsx`, `src/ui/SectionReader.tsx`, `src/ui/MassReferenceView.tsx`, `src/styles.css`; tests below. No new dependency, data file in the application, permission or storage key.

**Acceptance.** `tests/phrases.test.ts`: over 2,000 corpus lines every word is in exactly one phrase, phrases are in order and none is empty; `phraseSteps` run in slices gives the same as `splitPhrases`; an empty side gives none; a missing table gives the word alone; a link outside the phrase is not returned; the lines of `expected-phrases.json` give its phrases with the table its hash was made from, a copy of which is kept beside it as `tests/fixtures/wordPairs-trial.json` (SHA-256 `501aa7393ec24a212604cdc97aaadd031ef80919d09a225092ad1654bae85441`); `verbForms` on that table gives 1,129 and 5,331 forms. `tests/phraseMatchingSample.test.ts`: the 300 items give exactly the recorded phrases and counterparts of the v2 file with the application's own table. `tests/hoverPhrase.test.ts` on rendered output: a word under a saved highlight keeps the highlight's element and colour; a rubric keeps its class; the text of the line is unchanged; a hovered line has no `.xlate-echo`; a selection removes the hover classes and adds the soft phrase on the other side only; a touch draws nothing on the touched line; the spoken line has no hover class; with `suppressCallout` the box is absent and the phrase stays lit; the box for "nostro" does not show "lord" and shows its phrase; the menu has the second heading for a word and for a selection within one line, and none across lines. By hand in the web application, in both layouts, in Missal, Office, Scripture and Mass Reference, hovering Latin and English: Ruth 2:1, the Introit of the day, a shaded verse, a word under a saved highlight, a whole Gospel stored as one line, during which the page must keep scrolling, and a mapped line of Mass Reference with the comparison open. On the signed Android build: a touch, a long press on a word in each language whose menu shows the matching phrase, and the selection handles dragged afterwards.

### L.61 Listen and the app never fail without words (PROPOSED 2026-12-25, unsigned)

Written by the Listen thread. Nothing here may be built until the operator signs it. It adds to §L.47.10 and changes none of its text, and it does not touch the wording of §L.57.

**What happened.** In the v3.32.69172 AppImage the web view could not create a sound element. The player showed "Preparing the reading…" and then the page's own process ended. The window kept its last picture, so the listener saw a dead window and no reason (three runs, 2026-12-25, cloud container, Ubuntu 24.04). §L.47.10 has a message for a failed voice engine and for a refused start, but none for a start that never answers, and the application has nothing at all for a page that ends.

**L.61.1 A start that never answers (every platform; `src/core/tts/kokoroEngine.ts`).** `KokoroPorts` gains `after(ms: number, run: () => void): () => void` (the real one is `setTimeout` and returns its `clearTimeout`). In `play()`, immediately before `await audio.play()`, the controller starts `after(SOUND_START_LIMIT_MS, …)` with `SOUND_START_LIMIT_MS = 10000`, and cancels it as soon as that promise settles either way, and in `pause()`, `stop()` and when another piece becomes `this.audio`. If it fires while that element is still `this.audio` and `playbackRequested` is true: `audio.pause()`, `playbackRequested = false`, `this.stopTimer()`, and emit `{ status: 'paused', statusNote: S1 }`. Making continues as in §L.47.10. Pressing play runs the same rule again. A late settlement of the abandoned promise is void by the existing check `audio !== this.audio || !this.playbackRequested`.

- **S1** = `Sound could not start. Press play to try again.`
- 10 seconds is the thread's choice, not a measurement: the start took under one second in every run here, and no slow phone was timed.

**L.61.2 The page ends (Linux desktop only).** New `src-tauri/src/page_watch.rs`, registered in `run()` with `.manage(PageWatch::default())`, `.setup(page_watch::watch)` and the command `page_restart_notice`.

- `PageWatch { last_reopen: Mutex<Option<Instant>>, notice: AtomicBool }`.
- `pub fn decide(since_last: Option<Duration>) -> Decision` with the closed set `Decision::{Reopen, TitleOnly}`: `TitleOnly` when `since_last` is `Some` and under 60 seconds, otherwise `Reopen`.
- `watch` (compiled for `target_os = "linux"`; on every other platform it returns `Ok(())` and does nothing): takes the window labelled `main`, and inside `with_webview` connects `inner().connect_web_process_terminated`. The handler computes `decide`. `Reopen`: store `Instant::now()` in `last_reopen`, set `notice` to true, call `window.reload()`. `TitleOnly`: `window.set_title(T1)` and nothing else, so an app that ends its page on every start cannot loop.
- `#[tauri::command] page_restart_notice(state) -> bool` returns `notice` and sets it to false, so the line shows once.
- `src-tauri/Cargo.toml` gains `webkit2gtk = "2.0"` under `[target.'cfg(target_os = "linux")'.dependencies]` (the version Tauri 2.12 already uses; no new library is downloaded).
- New `src/ui/PageRestartNotice.tsx`, rendered once as the first child of the root element in `src/App.tsx`. On mount, when `isTauri()`, it invokes `page_restart_notice`; on `true` it renders `<div className="page-restart-notice" role="alert">` holding P1 and a `<button>` labelled `Dismiss` that removes it. It is a line, not a window, menu or drawer, so it takes no back layer. Its rule `.page-restart-notice` goes in `src/styles.css`: full width, and the same background, text colour and padding as `.voice-gate-banner` in `src/ui/library/library.css`.
- **P1** = `SanctissiMissa stopped unexpectedly and has reopened. If this happens when you press Listen, sound is not working in this copy of the app.`
- **T1** = `SanctissiMissa stopped. Please close it and open it again.`

**L.61.3 Platforms (closed set).** Linux desktop (AppImage, deb, rpm): L.61.1 and L.61.2. Windows, Android, browser, macOS: L.61.1 only. Reason: the ended page was seen on Linux only; Tauri offers its own "page ended" hook on Apple systems alone, and nothing was observed or tried on Windows or Android, so nothing is claimed for them.

**L.61.4 Strings (closed set).** S1, P1, T1 and the button label `Dismiss`. No other text is added.

**L.61.5 Acceptance.**
- Unit, `tests/ttsKaraoke.test.ts`: with an injected `after` and an audio whose `play()` never settles, firing the timer gives `status: 'paused'` and `statusNote` S1; settling before it fires cancels it; pause, stop and moving to another piece cancel it; pressing play afterwards starts a new timer.
- Rust, `page_watch::tests`: `decide(None)` and `decide(Some(60 s))` are `Reopen`; `decide(Some(59 s))` is `TitleOnly`.
- In the real app, on Linux: with the page's process ended from outside (`kill` of the WebKitWebProcess), the app reopens on the Mass map with P1; `Dismiss` removes it; a second kill within 60 seconds leaves the window and sets the title to T1; a kill after 60 seconds reopens again.
- Not proven before building: that WebKitGTK loads the page again after `reload()` once its process has ended. The third test above is what shows it. If it does not, this section is wrong and returns to the operator; no other remedy is to be improvised.

**Picture.** `/mnt/project-files/listen-sound-messages/proposed.png` (sha256 `199bcab5b4bb07e863d4a272bc884d84dcd7cb24a30e8be6893c98c63f56d567`): today's real player from v3.32, and the two new lines drawn onto real pictures of the player and the app.

### L.63 A voice kept in the app is also copied to the shared folder (PROPOSED 2026-12-25, unsigned)

**Metadata:** project SanctissiMissa Lite / mba.robin.helloword; operator Robin; architect Claude; baseline master `98cfbd0`; scope: the Android application. Nothing changes in the desktop applications, which have no store of their own, or in a browser, which already does this.

**What happened (v3.32.69172, Android 15 emulator, 2026-12-25).** The voice was first kept in the app, then the shared folder was chosen with no internet. The reading played, but the voice's large file (326 MB) never reached the shared folder; the small files did. Another app would have to download it again.

**Why.** Two signed sentences cannot both be met today. L.49.4 step 3: a file found only in the app's own store "is used at once" and "is published into (a) by the writer in L.49.9 beside the reading". L.47.11: a saved model file "is never read back into the page". The page's operations offer no other way to copy it, so the program skips the copy without a word. This was noted in CHECKLIST.md after the build of L.47 and is settled here. Both sentences stay as they are.

**L.63.1 One new operation, `model-copy`.** The page names the model file and a write generation; it never sees the bytes and cannot name a path. `shared_asset_command` (Rust) finds the copy in the app's own store with the one verified lookup of L.49.6 and hands its path to the Android plug-in, replacing any path in the request. No verified copy there: `Verified private model is missing`. The plug-in refuses a path outside the app's own data folder even so. It then does what a download does (L.47.11), with this file in place of the network, in this order: (1) a staged file, written in steps of 1,048,576 bytes and synced once; (2) its size and SHA-256 checked; (3) a second look for a finished copy, because another app may have completed one meanwhile: if there is one, the staged file is deleted and the finished copy stays; (4) otherwise the final name, `meta.json`, and `.complete` last; (5) the index line. If a verified copy is there before step 1, only step 5 is done. On any failure the plug-in deletes its own staged file and nothing else. On the desktop the operation is refused: `No app-private store on this platform`.

**L.63.2 It holds nothing up, and there is one at a time.** The copy runs on a thread of its own, not on the one that answers the page's other requests, so a voice can be opened, read or downloaded while it runs. Steps 3 to 5 and the same steps of `model-begin` and `model-finish` run under one lock in the plug-in, so two writers never finish the same file or write the index together. There is at most one copy per file: a second request for the same file, for instance after the page was reloaded, waits for the running copy and gets its answer. Choosing "in this app only", choosing the other voice size, or closing the player does not cancel a copy; it runs to its end. A download of the same file that ends second finds `.complete` in step 3 and discards its own.

**L.63.3 When.** In `doPrepare`, after the engine has loaded the file from the app's own store, when the location is `shared` and `modelPresence` answered `private`. It starts by itself, without a question, as signed: it uses no network. Until it ends the status line shows the copying line in force (S9, or its replacement if L.57 is signed). When it ends, the recorded source of the file changes from `private` to `shared`, and the selector's suffix follows from that. The copy in the app stays, because the signed rule never deletes it, so the 326 MB are then on the device twice.

**L.63.4 If it does not finish.** The reading is not touched. Without `.complete` the staged file is never used, and the copy is tried again at the next preparation of the voice. An app that is closed or killed deletes nothing, so the staged file has one fixed name, `mba.robin.helloword.copy.part`, in the folder of that one file: the next try finds it by that name, deletes it and starts from the beginning. So at most one unfinished copy is ever left behind, and no other app's staged file is touched. If the folder itself is gone, the signed card S5 is shown. A folder with too little room is the same case as any other failure: the voice goes on working from the app.

**Not chosen.** *Copying through the page in small steps.* It needs no new operation, but it breaks the sentence of L.47.11, and today's read operation returns each byte as a number in text, over 1,200 times for this file, while the voice is being made.

**Not changed.** The same note in CHECKLIST.md names a second case, a voice found only in the older folder layout. It works as today: the file is copied first and the reading waits.

**Files:** `src-tauri/src/shared_assets.rs` (`validate`, `shared_asset_command`), `src-tauri/gen/android/app/src/main/java/mba/robin/helloword/SharedAssetsPlugin.kt`, `src/core/storage/sharedAssets.ts` (`copyModelToShared`), `src/core/tts/kokoroEngine.ts` (`doPrepare`), tests below.

**Acceptance.** `tests/sharedModelsFirst.test.ts`, with the application's side stood in: a large file present only privately while the location is `shared` gives exactly one `model-copy`, after the engine's load, with no `model-read` and no network request; the recorded source is `shared` when it ends; a failed copy leaves the voice ready and is tried again at the next preparation; a lost folder shows S5; with the location private there is no `model-copy`. The first of these fails on master `98cfbd0`. Rust: a path in the request is ignored; a private copy with a wrong SHA-256 is refused. Emulator: a path outside the app's data folder is refused; the app stopped in the middle of a copy leaves one staged file, and after the next start there is a finished copy and no staged file. On the Android 15 emulator, step E again: within the reading or soon after it, `model.onnx` with 325,532,232 bytes and `.complete` are in the shared folder, the reading does not stop because of the copy, and after the app's data is cleared and the folder chosen again, Listen plays in aeroplane mode.

### L.68 — Release runs leave Mac out unless it is asked for (SM-MAC-OFF-20261225)
**Metadata.** Operator Robin; project SanctissiMissa v3; master baseline 09466c9; proposed 2026-12-25; **unsigned: nothing here is built until the operator says yes.** Operator's words, 2026-12-24: “we don't support mac so don't waste time on it now”, “don't delete config for it”, “just don't build it” (typing corrected).

**What it changes in signed text.** L.32.5 keeps the Mac file in every all-platform run; that part ends, and its rule that Mac is experimental and on request stays. In L.28 and its source-run rule, “five platforms”, “five platform archives” and “five manifests” become four (web, Windows, Linux, Android) for a run without Mac. Every other check of L.28, L.32, L.32.1 and L.36 stands. This is the rule of L.56.7 on its own, so that it does not wait for the question of which machine builds. If L.56 is signed too, both name the same input and the same behaviour.

**L.68.1 The run.** `build-all-platforms.yml` and `hosted-native.yml` get one input, `mac`, true or false, default false; the first passes it to the second. With `mac` false the Mac job is absent from the job list of the run: the platform list of the `build` job is made without it, not started and skipped. With `mac` true the job list is exactly today's.

**L.68.2 The publisher.** `scripts/publish_verified_release.py` decides from the run's own job list whether Mac was asked for: the job `build (macos, macos-latest)` is there or it is not.
| Mac job in the run | Mac file in the run | Result |
|---|---|---|
| absent | absent | publishes; the archive index records `"macos": "not built"` |
| absent | present | refused |
| present, succeeded | present | publishes, as today |
| present, failed or cancelled | any | refused, as today |
| present, succeeded | absent | refused, as today |

A run therefore never leaves Mac out because it failed. The release page of a run without Mac names no Mac file. Releases already published keep their Mac file and still verify. The next version is reserved as after any complete run.

**L.68.3 Kept.** The Mac settings in `src-tauri/tauri.conf.json`, its icons, its recipe in `scripts/release.py`, and `build_all.sh --platform macos`.

**Files:** `.github/workflows/build-all-platforms.yml`, `.github/workflows/hosted-native.yml`, `scripts/publish_verified_release.py`, and one test file for the publisher, `tests/publisherMac.test.ts`.

**Acceptance.** The five rows of L.68.2 as tests, and one older release with Mac still verifying. Then one real run with the default: no Mac job, the files for web, Windows, Linux, APK, AAB and the symbols zip published from one version, and the next version reserved.

### L.57 — Listen asks about hearing the text, in plain words, and says the voice is shared wherever that is true (SM-LISTEN-PLAIN-WORDS-20261225)

**Metadata:** Robin; 2026-12-25; operator directive after pressing Listen in v3.32: "do not refer to technical jargon like mba.robin … the question is not a good one--they don't know if they want to download it--that's not what they're clicking listen for"; "our shared downloads is a BIG USP … only once". Status: PROPOSED, not signed. Amends the wording and three behaviours of L.47 and L.49; where a file is looked for, how it is checked, and where it is saved are unchanged.

**L.57.1 Rules for every sentence the listener sees about the voice (binding on later sections too).**
1. The listener pressed Listen to hear the text. Every card says what they get ("Hear this read aloud") before what it costs.
2. No technical word: not "mba.robin", "Kokoro", "model", "assets", "verified", "on-device", "inference", "SHA", a file name or a path. The single exception is L.57.4 P5 and P9, where the listener must pick a folder in the system's own picker and that picker shows the folder's name.
3. Where the voice is kept in the shared folder, the card says it is downloaded once for all our apps on the device. Where it is not (a browser's own storage, or "kept in this app only"), no card says or implies sharing.
4. The listener is never asked to choose between voice files in order to hear something. That choice exists only inside "Voice options" (L.57.5).
5. A message never shows a raw error text. Raw texts go to the diagnostics log (`debugEvent`), and the listener sees one of the closed sentences of L.57.6.
6. The same pattern applies to any later large download (a chat model of several gigabytes): what you get, then "once, for all our apps on this device" where true, then the size, with the buttons "Get … and …" and "Not now". This section builds nothing for chat.

**L.57.2 Behaviour changes (closed set of three).**
1. *The web version never shows a folder card when Listen is pressed.* L.49.4 step 1 and L.49.5(1) applied the `ask` card S2 on the web. From now the web location state `ask` behaves as `private-only` for the search and the offer: the voice is looked for in, and saved to, the browser's own storage, with offer P2. The folder picker is reached only from "Voice options" (button P8b), which shows card P9. State `ask-again` (a folder the listener chose earlier) still shows its card (P7), because a choice the listener made is being honoured.
2. *The offer has a second button, "Not now".* It closes the card, sets `modelStatus` to `idle` and `statusNote` to empty, stores nothing and fetches nothing. The next Listen shows the offer again.
3. *The voice file selector, the storage line and the V1 hint move inside a closed "Voice options" disclosure* (L.57.5). Nothing about which file is used automatically (L.47.12) changes.

**L.57.3 Names.** The two registered labels become "English voice · larger" (`kokoro-82m-v1.0-fp32`) and "English voice · smaller" (`kokoro-82m-v1.0-q8`). `{label}` is no longer used in any message; messages say "the voice". `{n}` and `{a}` are megabytes as in L.47.13.

**L.57.4 Cards (closed set, exact).**
- P1, offer when the voice will be saved to the shared folder (location state `shared`): title "Hear this read aloud"; text "Get the voice once ({n} MB). It is kept in one place for all our apps on this device, so none of them downloads it again, and it works without a connection."; buttons "Get the voice and listen" and "Not now".
- P2, offer when it will be saved privately (`private-chosen`, `private-only`, and web `ask`): title "Hear this read aloud"; text "Get the voice once ({n} MB). After that it works without a connection."; same buttons.
- P3, either offer when some files were found: the text begins "Part of the voice is already on this device. Get the remaining {n} MB." followed, for P1 only, by " It is kept in one place for all our apps on this device, so none of them downloads it again."
- P4, Android, state `ask`: title "Hear this read aloud"; text "Our apps keep one voice on this device and share it, so it is only ever downloaded once. To look for it, Android asks you to allow one folder. It opens next: tap Use this folder, then Allow."; buttons "Continue" and "Not now"; below them a plain text button "Keep the voice in this app only". "Continue" opens the picker exactly as "Choose folder" did; "Not now" is L.57.2(2).
- P5, the picked folder is not the shared one (was S12): "That isn't the folder our apps share. Press Continue again and tap Use this folder on the folder that opens. If another folder opens, go to Documents and pick the one named mba.robin."
- P6, Android, state `lost` (was S5): title "The shared voice can't be reached"; text "The folder our apps share was moved or is no longer allowed. Allow it again: it opens next. Tap Use this folder, then Allow."; buttons "Continue" and "Keep the voice in this app only".
- P7, web, state `ask-again` (was S4): title "Allow the shared voice again"; text "Your browser needs your OK again to use the voice folder you chose."; buttons "Allow" and "Keep the voice in this browser only".
- P8, storage line inside Voice options (was S11): "Kept in one place for all our apps on this device" | "Kept in this app only" | "Kept in this browser only". P8b, the button beside the second and third where a shared folder is possible: "Share it with our other apps".
- P9, web, after P8b: title "Share the voice with our apps on this computer"; text "Choose the folder our apps share. It is named mba.robin; make it if it isn't there."; buttons "Choose folder" and "Keep the voice in this browser only".
- P10, metered connection: title "Get the voice now ({n} MB)?"; text "You're on mobile data or a metered connection."; buttons "Get it now" and "Wait for Wi-Fi". The storage line is no longer shown in this card.
- S1 and S2 are retired. Card regions' accessible names become "Voice download" (offer and P10) and "Shared voice" (P4, P6, P7, P9).

**L.57.5 Voice options.** In `VoiceGateCard`, one HTML `details` element, closed by default, with `summary` "Voice options". It is an inline disclosure, not a window, menu or drawer. Inside, in this order: the existing selector, labelled "Voice size", options by L.57.3 with the suffix " · ready" (was S13 and S14) or " · {n} MB to get" (was S15); the hint (was V1) "The larger voice reads faster on this device."; the storage line P8 with "Approximate word timing" after it as today, and button P8b. In `AudioMiniPlayer` the label "English Kokoro voice" becomes "Voice", the badge "Kokoro-82M" / "Kokoro-82M (not ready)" becomes "Voice ready" / "Getting the voice", the player's accessible name becomes "English audio player", and the progress bar's becomes "Voice download progress".

**L.57.6 Status lines (closed set, exact).**
- N1 (was S18): "Looking for the voice on this device…"
- N2 (was M1, S19): "Getting the voice… {a} of {n} MB"
- N3 (was M2): "Checking the voice…"
- N4 (was M3, S20): "Getting the voice ready…"
- N5 (was M4): "Loading the voice… {a} of {n} MB"
- N6 (was M5): "Saving the voice for next time… {a} of {n} MB. Keep this page open until this finishes."
- N7 (was M7): "The voice works now but couldn't be saved on this device. It will need to be downloaded again next time."
- N8 (was S6): "The voice is already on this device, shared between our apps. Nothing to download."
- N9 (was S9): "Sharing the voice with our other apps…"
- N10 (was S10): "A saved copy of the voice was damaged, so it wasn't used."
- N11 (was S16): "The voice isn't on this device yet and there is no connection. Connect once to get it."
- N12 (was S17): "The voice couldn't be saved on this computer, so it will be downloaded again next time."
- N13: "The voice couldn't be downloaded. Check your connection and press Listen again." (any failure of a file request or its stream)
- N14: "The download didn't arrive intact, so it wasn't used. Press Listen to try again." (a size or SHA-256 mismatch)
- N15: "The voice couldn't start on this device. Press Listen to try again." (any failure of the worker, the native engine or the making of sound; replaces "Kokoro audio failed: …")
- N16: "Tap Play to start the reading." (replaces "Tap Play to start audio. …")
- N17: "The sound couldn't play. Tap Play to try again." (replaces "Audio output failed. Retry Kokoro playback.")
- N18: "Paused. The rest of the reading is still being prepared." (replaces "Paused; Kokoro audio is still being prepared.")
- N19: "Stop the current download before changing where the voice is kept."
- N20: "Reading aloud needs a secure page. Open the site with https, or use the installed app."
W1 to W4, "Waiting for Wi-Fi. No audio is playing.", "Sleep timer ended." and "Word highlights are approximate." are unchanged.

**L.57.7 Two descriptions elsewhere.** `MassReferenceView`: "…Map, with English read aloud on your device and an Ordinary Form comparison for every article." `LibraryView`: "Every English book can be read aloud on your device, with each word lit as it is spoken."

**L.57.8 What is superseded.** L.49.8: S1, S2, S4 to S20 and the three button labels, all replaced as marked above; its card layout rule stays. L.49.4 step 1 and L.49.5(1): only as L.57.2(1). L.49.4 step 5: only by adding "Not now". L.49.4 "Choosing": the selector's place and suffixes, by L.57.5. L.47.12: the two labels, and where V1 is shown. L.47.13: M1 to M5, M7, V1 and `{place}`. Everything else in L.47 and L.49 stands.

**L.57.9 Files (closed set).** `src/core/tts/kokoroEngine.ts` (the message constants, `downloadOfferText`, `optionSuffix`, the error-to-sentence mapping at the existing `emit` sites, a new public method `declineModelDownload()`, and the web `ask` rule in `doPrepare`), `src/core/tts/kokoroAssets.ts` (two labels), `src/core/tts/types.ts` (no new field), `src/ui/tts/VoiceGateCard.tsx`, `src/ui/tts/AudioMiniPlayer.tsx`, `src/ui/MassReferenceView.tsx`, `src/ui/library/LibraryView.tsx`, `src/ui/library/library.css` (the text button of P4 and the disclosure), `tests/sharedModelsFirst.test.ts`, `tests/ttsKaraoke.test.ts` and any test that quotes a replaced sentence. No native code, no dependency.

**L.57.10 Acceptance.** (1) A test reads every string literal in the files of L.57.9 that reaches the screen and fails on any of: "mba.robin" outside P5 and P9, "Kokoro", "model", "asset", "verified", "on-device". (2) In the web version with nothing saved, Listen shows P2 with no folder card and no request for a voice file before "Get the voice and listen"; "Not now" leaves no card and no request. (3) With the shared folder available and empty, the offer is P1; with it holding the voice, no card is shown and N8 appears. (4) A forced failed request shows N13, a forced wrong hash N14, and neither shows a file name. Not proven by a passing build: every sentence on a real Android phone, including what the system picker actually opens on Android 10 and earlier, where the app cannot create the folder in advance.

**L.57.11 Not yet true everywhere.** "For all our apps on this device" is true of the folder. Another app benefits only if it uses this same voice, and on Android each app asks for the folder once. No second app of ours using this voice has been tested.

### L.58 True About text, source address on the loading screen (PROPOSED 2026-12-25, unsigned)

**Metadata:** project SanctissiMissa Lite / mba.robin.helloword; operator Robin; architect Claude; baseline master `ca10ce7`; scope: words shown in About, on the loading screen and in the privacy page. No change to what the app stores or contacts. Robin, 2026-12-25: the source is going public, with "the about and load splash containing [a] matter of factly url to github". The address below is the intended name from the README, chosen by the coordinator; Robin may change it.

**Why.** About says that nothing is sent to external servers and that the app is proprietary. The Bookstore, purchases and the voice download use the internet, and the source is going public. The privacy page describes Firebase Analytics, which the app does not contain, and leaves out purchases.

**One address, one place.** `APP_LINKS` in `src/core/model/appLinks.ts` gains `sourceCode: 'https://github.com/rebots-online/sanctissimissa-lite'` and `sourceCodeLabel: 'github.com/rebots-online/sanctissimissa-lite'`. No other source file writes the address, except the static privacy page. The repository must open publicly before a public launch; creating it is the operator's step.

**Loading screen** (`src/ui/SplashScreen.tsx`). In `.sm-splash-copyright`, after the version, a line break and `sourceCodeLabel` as plain text, not a link. The brief screen before the page program starts, in `index.html`, is unchanged.

**About, Links** (`src/ui/AboutView.tsx`). After the site link, a link to `sourceCode` with the text `github.com/rebots-online/sanctissimissa-lite — source code`.

**About, exact text** (`src/content/about.ts`). `origin` is not touched. The other four slots become:

*Purpose*

> The mission of SanctissiMissa is to provide priests, seminarians, and laity with a comprehensive digital tool for the Traditional Latin Mass and Divine Office. The application supports:
>
> * Full Missal Reader with bilingual Latin-English text and rubrical color indications
> * Perpetual calendar computed on demand using Butcher's Easter algorithm and 1962 precedence rules
> * Divine Office with the complete eight-hour cycle
> * Sacred Scripture browser with verse-level navigation and liturgical citation cross-references
> * Word search: select a word in the text to find where else it appears
> * Journal and Homily Planner for liturgical preparation and accompaniment
> * Theme system with multiple visual families and light/dark modes
>
> The texts come with the app and can be read without a connection. All scripture gap-fills come from vendored Clementine Vulgate (Latin) and Douay-Rheims (English) texts.

*Acknowledgements*

> This project stands on the shoulders of many contributors:
>
> * **László Kiss** — Divinum Officium (MIT), vendored in VENDORED/divinum-officium/ as the base corpus. Ingest-time gap-fill and cross-translation mean the shipped corpus is a derivative of Kiss's work, not a mirror of it.
> * **The Tauri team** — Cross-platform application framework
> * **The React and Vite communities** — Modern frontend tooling
> * **sql.js** — SQLite compiled to WebAssembly
> * **Kokoro, eSpeak NG and ONNX Runtime** — The voice you hear in Listen
> * **CKEditor** — The editor for notes, journal and homilies
> * **All translators and rubricists** — Whose work makes the Traditional Latin Mass accessible
>
> Special thanks to the monastic communities and scholars who have preserved and transmitted the liturgical tradition through centuries of change.

*Privacy*

> What you write stays with you. The app has no account, no advertising and no usage tracking.
>
> * **On your device** — Notes, highlights, journal entries, homilies and voice memos are kept on this device. The app does not send them anywhere. If your phone's own backup is on, it may include them.
> * **Without a connection** — The Mass, the Office and the Bible come with the app.
>
> The app uses the internet for these things:
>
> * **Bookstore** — Opening the Bookstore fetches the list of books from our server. Like any server, it sees your internet address.
> * **Purchases** — Google Play, or our web checkout, takes the payment. RevenueCat keeps the purchase record. Our server checks it under a random number, not your name, so that your books can be downloaded and restored.
> * **Listen** — If you choose to download a voice, it comes from Hugging Face.
> * **Web version** — The pages themselves come from our website.

*License* (the address comes from `sourceCodeLabel`)

> Copyright © 2026 Robin L. M. Cheung, MBA. All rights reserved.
>
> The source code is at github.com/rebots-online/sanctissimissa-lite. The liturgical corpus is a derivative work built on Divinum Officium (László Kiss, MIT-licensed): extended at ingest from the Clementine Vulgate and Douay–Rheims and re-realized as a graph + vector SQLite database. The application identifier is mba.robin.helloword.

**Privacy page** (`public/privacy-policy.html`). The page keeps its design, title and contact block. Effective date and "Last updated" become the day this section is signed. The numbered sections are replaced by the text below, one heading for each bold name. The hosted copy at `https://sanctissimissa.online/privacy-policy.html` is published by the operator and must match before a public launch.

> **Summary.** SanctissiMissa has no user account, no advertising and no usage tracking. What you write in the app stays on your device. The app uses the internet for the Bookstore, for purchases and, if you choose, to download a voice.
>
> **On your device.** Notes, highlights, journal entries, homilies, voice memos and reading settings are kept on your device. The app does not send them to us or to anyone else. If your phone's own backup is switched on, it may copy them to your backup account. The microphone is used only while you record a voice memo, where your device supports it. This data is removed when you delete it, clear the app's data or uninstall the app. Files that you exported or keep in a shared folder stay until you delete them.
>
> **Bookstore.** Opening the Bookstore asks our server for the list of books. Our server receives your internet (IP) address, uses it to limit abuse, and may record it in its log with the time and the page requested.
>
> **Purchases.** Payments are taken by Google Play in the Android app and by the web checkout on the web. We never receive your card number. RevenueCat, our purchase service, receives a random customer number, the products bought and technical details of the purchase, and may work out your country from your internet address. Our server keeps the same random number, the purchase events and the books you own, so that you can download and restore them.
>
> **Voices.** If you choose to download a voice for Listen, your device fetches the file from Hugging Face, which sees your internet address. The text you listen to is read on your device and is not sent.
>
> **Web version.** Our website delivers the pages and, like any web server, receives your internet address.
>
> **Sharing.** We do not sell your data and do not use it for advertising. The services above receive only what is described here.
>
> **Deleting your data.** Write to sanctissimissa@robin.mba to have your purchase record deleted. After that, books bought under it can no longer be restored.
>
> **Children.** The app is not directed at children under 13 and does not ask anyone for a name, an address or other personal details.
>
> **Other services' policies.** RevenueCat: https://www.revenuecat.com/privacy. Google: https://policies.google.com/privacy. Hugging Face: https://huggingface.co/privacy.
>
> **Contact.** Robin L. M. Cheung, MBA. sanctissimissa@robin.mba. Source code: https://github.com/rebots-online/sanctissimissa-lite.

**Supersedes** the privacy bullet of the earlier "About privacy bullet" item. The corpus attribution wording of stanza AM is kept word for word.

**Acceptance.** `tests/aboutText.test.ts`: About no longer contains "does not transmit any data", "proprietary" or "nothing references outside"; it names the Bookstore, RevenueCat and Hugging Face; the address appears in `src/` only in `appLinks.ts`; the loading screen and About use `APP_LINKS`; the privacy page contains no "Firebase" and names RevenueCat and Hugging Face. The existing `aboutMedia` and `workspaceNavigation` tests pass unchanged. On a 412-pixel-wide screen neither page scrolls sideways.

### L.71 — Android is built for ARM only: arm64 and armv7 (SM-ANDROID-ARM-20261225)
**Metadata.** Operator Robin; project SanctissiMissa v3; master baseline 9a357a3; proposed 2026-12-25. Operator's words, 2026-12-25 03:42 Toronto, on the two Intel types `i686` and `x86_64`: “remove them”.

**What it changes in earlier text.** L.32 “Android parity” names four types and says “exactly”. The set becomes exactly two: `arm64-v8a` / `aarch64-linux-android` / `aarch64`, and `armeabi-v7a` / `armv7-linux-androideabi` / `armv7`. Wherever L.32, L.28, K.5AT or a later section says four Android types, libraries, lanes or targets, it now means these two. Everything else there stands: one signed APK and one AAB that carry both types, the package name, the production key, API 24 to 36, 16 KB pages, and one whole symbols zip.

**L.71.1 What changes for people.** ARM phones and tablets, 64-bit and 32-bit, are served as before. Play stops offering new versions to devices that run only Intel code. Some Intel Chromebooks run ARM apps through their own translation; whether a given one still gets the app is for Play to decide, and the device count in Play Console shows it before the version is sent out.

**L.71.2 Where the set is named.**
| File | Change |
|---|---|
| `scripts/release.py`, `ANDROID_ABIS` | two entries; the Tauri targets, the receipt, the APK and AAB checks and the choices of `--android-native-abi` already read this table |
| `scripts/publish_verified_release.py`, `ANDROID_ABIS` and the table of triples | two entries |
| `scripts/package-android-symbols.sh`, `abis` | two entries |
| `src-tauri/gen/android/buildSrc/src/main/java/mba/robin/sanctissimissa/kotlin/RustPlugin.kt` | the three default lists hold the two ARM types |
| `src-tauri/gen/android/buildSrc/src/main/java/mba/robin/sanctissimissa/kotlin/BuildTask.kt` | the map from target to type holds the two ARM types |
| `src-tauri/gen/android/app/build.gradle.kts` | the two Intel lines of the debug-symbol list go |
| `src-tauri/.cargo/config.toml` | the two Intel sections go |
| `.github/workflows/hosted-native.yml` | two lanes, two Rust targets, two downloads |
| `README.md`, `BUILD_INSTRUCTIONS.md`, `DOCS/RELEASE-OPERATIONS.md`, `DOCS/TEST_RUBRIC.md` (PAR-ABI) | name the two types |

**L.71.3 The package check.** An APK or AAB with a native library for any type besides these two is refused, and so is one that lacks either of the two. Releases already published keep their files.

**Acceptance.** `tests/androidTypes.test.ts` reads every file in L.71.2 that builds or checks and finds the same two types in each and neither Intel type. The next release's APK and AAB each list exactly `arm64-v8a` and `armeabi-v7a`, and its symbols zip holds exactly those two libraries.

### L.72 — The version goes up once, after a complete run (SM-VERSION-AFTER-SUCCESS-20261225)
**Metadata.** Operator Robin; project SanctissiMissa v3; master baseline 9a357a3; proposed 2026-12-25. Operator's standing rule: the minor version goes up exactly once, after every platform in the run has built successfully, and a failed or cancelled run uses up no number. The build number keeps its five digits (Admin-Manual CC2: epoch minutes % 100000).

**What it changes in earlier text.** Three sentences give way: “Allocate one fresh minor … before building” and “A fresh dispatch, including a retry, allocates another stamp” (Release automation RA-20261220); “must increment MINOR again (even pending source reservation)” and “Never reuse a prior build version even after failure” (L.32, Release identity). In their place, a run takes the minor that master already carries and gives it a new build number. A full version, build number included, still belongs to one run only. The increase after success in L.32.1 and L.32.3 stays and becomes the only one, on every route.

**L.72.1 The rule by example.** Master carries 3.36.
| What happens | Version of the files | Master afterwards |
|---|---|---|
| Every platform builds | 3.36.70001 | 3.37 |
| One platform fails, and the run ends there | 3.36.70001, incomplete | 3.36 |
| The next run, with or without a source change | 3.36.70085 | 3.37 if complete |
| The run is cancelled | none, or incomplete | 3.36 |
| Only the failed platform is built again, from the same source, in the same run, and succeeds | 3.36.70001 | 3.37 |

**L.72.2 A complete run.** One run builds web, Android, Windows and Linux, in that order where one machine does them in turn, and Mac only when asked for (L.68). It goes straight through: a platform that fails is recorded and the next one starts. On Linux, `build_all.sh` includes Windows, through `scripts/build-windows.sh`, so ct112 makes the whole set in one run. A run is complete when each of its platforms has a manifest with status `built`, all with the same version, version code and source commit, and every listed file matches its size and SHA-256.

**L.72.3 Start of a run.** `scripts/stamp-version.mjs` gets two modes. `run` keeps MAJOR.MINOR and sets BUILD from the present minute; if that full version exists already, it waits for the next minute. `raise` adds 1 to MINOR and sets BUILD the same way. The version code stays MAJOR × 1000000 + MINOR. In `run` it may equal the code master carries; in `raise` it must be higher. Both must be above the highest code known at Play.
The run records its version files in one commit, `build: run <version> [skip ci]`, made on the newest master. This commit is not pushed to master. Every platform builds from exactly this commit.

**L.72.4 End of a complete run.** `scripts/release.py --finish` checks L.72.2, then:
1. fetches master and stops if master's minor is no longer the run's minor;
2. merges the run's commit into master, so the source of the files is in its history;
3. adds the receipt `dist/sanctissimissa-v<version>-verified-build.json` and the raise, commit `build: reserve next development version [skip ci]`;
4. pushes all of it to master in one normal push. If master moved meanwhile, it starts again at step 1, up to five times. It never forces a push.
Finishing a run a second time changes nothing. If two runs carry the same minor, the first to finish takes it; the other is refused at step 1, and its files are not released.
If the push fails, the files are good and the run waits for its finish: only `--finish` is repeated, and `build_all.sh` starts no new run on that machine until then.

**L.72.5 A run that is not complete.** Master is not touched. Its files stay where they are, told apart by their build number, and are not released: `dist/latest` does not point to them, no release page is made, and their AAB does not go to Play, because the next run carries the same version code.

**L.72.6 The two routes.**
| | ct112, `build_all.sh` | GitHub workflow |
|---|---|---|
| Where the run's commit waits | in ct112's own copy of the repository | on the branch `release-run/<run id>`, so that every job can fetch it |
| Who finishes | `build_all.sh`, as its last step, makes the commits of L.72.4 in ct112's copy | the publisher, first thing after its checks, before the release page |
| How it reaches GitHub's master | ct112 holds no GitHub login. The commits travel as one git bundle file beside the built files to Robin's computer. There `scripts/finish-run.sh <bundle>`, run in square-1, checks the bundle and does L.72.4 against GitHub's master with the login that computer already has | the workflow's own token |
| After a failed or cancelled run | nothing to undo | a last job, which always runs, deletes the branch |
The run counts as finished when GitHub's master has the raise. `finish-run.sh` works on a detached commit in a temporary worktree, so files being edited in square-1 are not touched.

**L.72.7 Files.** `scripts/stamp-version.mjs`, `scripts/release.py` (`stamp`, `next_development`, `local_build`, `lane` for Windows on Linux, new `--finish`), `scripts/finish-run.sh` (new), `scripts/publish_verified_release.py` (merges the run's commit before the receipt), `.github/workflows/hosted-native.yml`, `DOCS/RELEASE-OPERATIONS.md`, `BUILD_INSTRUCTIONS.md`, and one test file, `tests/versionAfterSuccess.test.ts`.

**L.72.8 The first time.** The numbers 3.33 and 3.34 stay unused. Once v3.35.69796 is complete, its commit goes to master, and the code of this section raises master to 3.36 once.

**Acceptance.** In a scratch repository, the five rows of L.72.1, two runs with the same minor, and a master that moves during the finish each end as written. Then one real run on ct112: before it GitHub's master carries a minor, all platforms are built with that same minor, and after it master carries the next one, with exactly one raise in its history for that run.
