# SanctissiMissa v3.0 (`mba.robin.helloword`) — Unified Implementation Plan

This plan aligns **SanctissiMissa** across all platforms as the **v3.0** successor to the live Google Play listing (`mba.robin.helloword`, currently `2.37.42002`) while delivering a functional **Anonymous Play Billing Bookstore**, platform-standard **on-device Kokoro-82M English TTS with glowing karaoke word-highlight** across every English reading surface, the **37-article Mass Reference Guide**, preserved **`mba.robin` org-shared asset storage**, and complete multi-agent decision minutes in `DOCS/`.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> All product, identity, commerce, TTS, and scope decisions below were explicitly confirmed during our design review and govern Waves 0 through 6. Execution begins only after your approval of this plan.

- **Confirmed Decision 1 — Global Package Identity (`mba.robin.helloword`) & Shared Org Plane (`mba.robin`):** Align all platforms (Android, Tauri Desktop, Windows MSIX, Web/PWA, release tooling) to `mba.robin.helloword` with Android launcher label **`SanctissiMissa`** and major version **`3.0.<BUILD>`** (`versionCode >= 300000`). Because the first two namespace labels remain `mba.robin`, Decision 22 org-shared storage for large public assets (Kokoro-82M weights now; `.zim` archives and future LLM weights later) stays 100% intact across sibling `mba.robin.*` apps.
- **Confirmed Decision 2 — Lite (No-Inference) Edition:** Companion chat, LLM model pickers, startup WebGPU probing, and default native `llama-cpp-2` compilation remain excluded in v3.0.
- **Confirmed Decision 3 — Core Platform USP (On-Device Kokoro-82M TTS + Glowing Karaoke Word-Highlight):** English narration uses on-device **Kokoro-82M (ONNX q8)**—matching your cross-app brand standard—with synchronized **glowing karaoke word-by-word highlight** everywhere English text renders (Bookstore/Library books, Holy Mass, Divine Office, Sacred Scripture, and Mass Reference), paired with a silent Wi-Fi preload and explicit ~250 MB metered-data cellular consent prompt.
- **Confirmed Decision 4 — v3.0 Expansion Scope:** **Include** Functional Bookstore (Catalogue, Purchase Sheet, My Library, Shared Book Reader + Study Tools), On-Device Kokoro-82M TTS + Karaoke Glow, and the 37-article Mass Reference Guide. **Defer** Gregorian Chant Workspace (`CH1–CH4` / `ChantView`) and Cloud/Firebase Sync past v3.0.
- **Confirmed Decision 5 — Zero-Sign-In Anonymous Play Billing on Android:** Android Play users tap **Buy** directly with **zero sign-in screen** via Google Play Billing + RevenueCat Android SDK (`>= 7.11`). This preserves your live Play Store *"No sign-in required"* positioning, avoids triggering Google Play's Account Deletion Policy, and keeps Play Data Safety minimal (*Purchase history* only). Restoring purchases across Android devices works automatically via Google Play *Restore purchases*.
- **Confirmed Decision 6 — Launch Starter Pack:** Ship **Free Haydock (`C002`)** bundled offline plus **3–5 rights-cleared, Ed25519-signed flagship paid public-domain editions** on day one (recommended: *Catena Aurea*, *Confessions*, *Imitation of Christ*, *Catechism of the Council of Trent*, *Holy Sacrifice of the Mass*). All remaining 55+ works remain browsable as *Coming soon* with provenance links and activate over-the-air without another Play release.
- **Confirmed Decision 7 — Multi-Agent Documentation Governance:** Wave 0 starts by writing complete, self-contained **Discussion Minutes, Decision Rationales, Rejected Alternatives, and Contract Amendments** in `DOCS/` (plus syncing Revision 3 of the Markdown/Word report and interactive `/report.html` SPA) for future agents and `~/Admin-Manual/` reconciliation.

> [!WARNING]
> **Contract Amendment Required for Anonymous Play Delivery:** The earlier September 13 Bookstore backend contract assumed mandatory OIDC JWT login for every paid download. To honor Confirmed Decision 5 (zero sign-in on Android), Wave 1 amends the Bookstore service so Android clients authenticate `/v1/license` and `/v1/packages/*` using a **server-verified Google Play Billing purchase token / RevenueCat anonymous customer proof** (never trusting an unverified client ID), while keeping optional Web/Desktop RevenueCat Web Billing + receipt-claim cleanly isolated behind a compile-time channel flag (`VITE_COMMERCE_CHANNEL`).

---

## 1. Overview & Core Concept

- **What It Does:** Upgrades the existing 1962 Traditional Latin Mass & Divine Office app into a complete offline liturgical, reading, reference, and audio-study sanctuary—combining the Subway Map, Bilingual Missal, Perpetual Calendar, 8-Hour Divine Office, and 73-Book Scripture with a permanent-ownership **Catholic Classics Bookstore**, **37-article Mass Reference Guide**, and **on-device Kokoro-82M narrated English with glowing karaoke word-highlight** across every reading surface.
- **Target Audience:** Traditional Latin Mass faithful, priests preparing homilies, students of Catholic classics, and existing `mba.robin.helloword` (`2.37.42002`) Play Store users upgrading seamlessly in place without losing a single highlight or note.
- **Key Value:** Zero-friction offline liturgy and free Haydock commentary, tap-to-buy permanent offline books on Google Play with zero sign-in wall, and instant brand-recognizable glowing karaoke on-device narration across the entire app.

---

## 2. User Experience & Visual Design

### Key User Flows
1. **Seamless Upgrade (`2.37.42002` → `3.0.x`):** Existing Play users update in place; read-only legacy fallbacks recover any prior `helloword` IndexedDB/localStorage annotations alongside native `sidecar.db`. First-run Lite orientation offers `Start orientation`, `Dismiss`, or `Later` (zero AI Companion steps).
2. **Everyday Liturgy + Mass Reference + Karaoke Narration:** Users navigate Holy Mass via the Vertical Subway Map or pinned Horizontal Map Strip. Every station lore popover links directly to its corresponding **Mass Reference** article (7 structured ceremonial perspectives + explicit 1962 vs. Ordinary Form comparison toggle that never alters the 1962 calendar). On any English passage (Mass, Office, Scripture, Reference, or Library book), tapping **Listen** starts on-device **Kokoro-82M** narration with a **glowing gold karaoke word highlight** moving smoothly word-by-word, backed by a persistent docked mini-player (`±15s`, `0.75×–2.0×`, pause/resume, sleep timer).
3. **Metered-Data Voice Asset Consent:** On Wi-Fi, the ~250 MB Kokoro-82M ONNX voice pack downloads quietly into the shared `mba.robin` asset store with a calm indeterminate progress indicator (*"Loading voice in the background…"* / *Pause*). On cellular/metered connections, a single respectful consent card asks **Download now** vs. **Wait for Wi-Fi**—never incurring surprise cellular charges.
4. **Zero-Sign-In Bookstore & Permanent Offline Library:** Opening **Bookstore** displays all 61 curated works, 8 prayer collections, and 7 bundles with accent-insensitive search and category/author/status filters. Each card shows one of four honest states: **Free · included** (Haydock), **Owned** (permanent offline copy), **Buy · [localized store price]** (populated live from Google Play Billing / Web Billing, never hardcoded), or **Coming soon** (browsable provenance, Buy disabled). On Android Play, tapping **Buy** opens a reverent Purchase Sheet (*permanent offline ownership*, *Restore purchases*) and launches native Google Play Billing directly with zero account wall. Once verified, the app downloads the Ed25519-signed package with pause/resume and opens it in the shared bilingual/monolingual reader with full highlights, CKEditor study notes, bookmarks, and optional user-initiated local voice memos.

### Visual Identity & Theme
- **Aesthetic Direction:** Editorial ecclesiastical print—preserving SanctissiMissa's warm parchment, deep rubric burgundy, and liturgical gold aesthetic across all **8 theme families × Light/Dark/System + optional glass** (16 variants total) plus the orthogonal daily liturgical season accent.
- **Typography & Layout:** Preserves bundled literary serif body typography, clean sans-serif chrome, the 1100px responsive two-column bilingual breakpoint (stacking cleanly on mobile with inline translated rubrics and ≥44px tap targets), pinned live date picker in the rail footer, and upgrades the desktop rail collapse toggle to Stitch's crisp `⇤` / `⇥` control.
- **Karaoke Glow & Motion:** Active spoken words receive a soft warm-gold glowing halo (`box-shadow` + high-contrast highlight token calibrated separately for Light and Dark themes) with smooth auto-scroll keeping the active phrase comfortably centered without jarring page jumps.
- **Bookstore & Reference Styling:** Mechanically adapts the frozen Google Stitch designs (`bookstore`, `library`, `reader`, `mass-reference`) strictly scoped under library theme tokens—zero external font/CSS CDN requests, zero duplicate navigation rails, and clean print-to-PDF stylesheets.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision A — Anonymous Play Billing vs. Mandatory OIDC Sign-In on Android:**
  - *Chosen Approach:* Anonymous Play Billing on Android (`VITE_COMMERCE_CHANNEL=play`) with server-verified purchase tokens for signed package delivery; optional Web Billing + receipt-claim on Web/Desktop (`VITE_COMMERCE_CHANNEL=web`).
  - *Why:* Eliminates login friction on Android, honors the live Play Store *"No sign-in required"* promise, avoids Play Account Deletion policy overhead, and eliminates needing an external OIDC server before v3.0 launch.
  - *Trade-Off Accepted:* Android purchases restore across Android devices via Google Play *Restore purchases* rather than syncing automatically to Web/Desktop until an optional cross-platform sign-in / Firebase sync wave is added later.
- **Decision B — Unified On-Device Kokoro-82M Engine Across Every English Surface:**
  - *Chosen Approach:* One shared Kokoro-82M ONNX TTS service + glowing karaoke text-highlighter integrated into the shared reading surface (Mass, Office, Scripture, Mass Reference, Library Books), storing weights in the shared `mba.robin` asset store.
  - *Why:* Establishes unmistakable cross-app brand identity with sibling `mba.robin.*` apps, avoids downloading the ~250 MB voice model separately per app, and works 100% offline in churches, planes, and retreats once loaded.
  - *Alternatives Passed Over:* Restricting narration to *Catena Aurea* only, or relying on inconsistent OS Web Speech voices that lack brand-standard voice quality and uniform word-level timing.
- **Decision C — Deferring Gregorian Chant Workspace (`CH1–CH4`) Past v3.0:**
  - *Chosen Approach:* Ship the 37-article Mass Reference Guide (including the 1962 *Ite, missa est* / *Benedicamus Domino* rubric correction) in v3.0 while deferring the 4-state Gregorian Chant planner/rehearsal workspace to v3.1.
  - *Why:* Delivers high-value Mass education immediately without stalling v3.0 on GregoBase/CMAA score-engraving and audio redistribution rights clearances.
- **Decision D — Play-Compliant Shared Asset Storage on Android:**
  - *Chosen Approach:* Keep Decision 22 `orgNamespace() === 'mba.robin'` automatic sharing on Desktop (`Linux/Windows/macOS`); on Android Play (`targetSdk 36`), offer an optional one-time Storage Access Framework (`ACTION_OPEN_DOCUMENT_TREE`) shared folder (`Documents/mba.robin.shared/`) for immutable public assets (Kokoro weights, future `.zim`/LLM weights) with silent fallback to app-private storage, while keeping private user data strictly app-private.
  - *Why:* 100% compliant with Google Play storage policies (zero `MANAGE_EXTERNAL_STORAGE`) while still preventing multi-app duplicate downloads of large model files.

---

## 4. Technical Architecture & Data Strategy

### System Architecture Diagram

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│          SANCTISSIMISSA v3.0 CLIENT (React + Tauri · mba.robin.helloword)    │
│                                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ Mass / Office│  │  Bookstore   │  │  My Library  │  │  Mass Reference  │  │
│  │ & Scripture  │  │ (61 Works,   │  │ (Free, Owned,│  │ (37 Articles,    │  │
│  │ (1962 Core)  │  │  Buy/Restore)│  │  Downloads)  │  │  1962 vs. OF)    │  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └────────┬─────────┘  │
│         └─────────────────┴─────────────────┴───────────────────┘            │
│                                     ▼                                        │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │ SHARED READING, STUDY & KARAOKE AUDIO ENGINE                           │  │
│  │  • Shared Bilingual/Monolingual SectionReader + StudyTools + VoiceMemo │  │
│  │  • Kokoro-82M TTS Controller (ONNX Web / Native Audio) + Word Timings  │  │
│  │    → Glowing Karaoke Word-Highlight Overlay + Docked Mini-Player       │  │
│  │    → Metered-Data Voice Gate (~250 MB) + Shared mba.robin Asset Store  │  │
│  └───────────────┬────────────────────────────────────────┬───────────────┘  │
│                  ▼                                        ▼                  │
│  ┌───────────────────────────────┐      ┌─────────────────────────────────┐  │
│  │ LOCAL PRIVATE STORAGE         │      │ COMMERCE & PACKAGE VERIFICATION │  │
│  │  • Sidecar SQLite (Journal,   │      │  • Single EntitlementController │  │
│  │    Homily, Bookmarks, Notes,  │      │  • Play Channel (Android AAB):  │  │
│  │    helloword legacy fallback) │      │    RC Android SDK >= 7.11       │  │
│  │  • Private IDB (Signed Books  │      │    (Zero Web Billing / Stripe)  │  │
│  │    & Local Voice Memo Blobs)  │      │  • Web/Desktop Channel:         │  │
│  └───────────────────────────────┘      │    RC Web Billing + Claim Flow  │  │
│                                         │  • EditionInstaller: WebCrypto  │  │
│                                         │    Ed25519 + HTTP 206 Resume +  │  │
│                                         │    SHA-256 Atomic Activation    │  │
│                                         └────────────────┬────────────────┘  │
└──────────────────────────────────────────────────────────┼───────────────────┘
                                                           │ HTTPS (Verified Proof)
                                                           ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│             BOOKSTORE SERVICE (Node 24 · SQLite WAL · Ed25519)               │
│  • Anonymous Play Proof Verifier (Play Token / RC v2 Customer Verification)  │
│  • EntitlementSyncBridge + HMAC-SHA256 RevenueCat Webhook Intake             │
│  • Ed25519 OfflineLicense & PackageManifest Signer + sign:edition CLI        │
│  • Authenticated HTTP 206 Range / ETag Immutable Edition Content Streamer    │
└──────────────────────────────────────────────────────────┬───────────────────┘
                                                           ▼
                    RevenueCat v2 API + Webhooks ◄───► Google Play Billing / Stripe
```

### Data Model & Interactive State Boundaries
- **Liturgical Corpus & Calendar:** Single canonical SQLite corpus (`missal.db` built from vendored Divinum Officium) with updated 1960 Codex Rubricarum §111 commemoration filtering (`CAL-5`) and corrected 1962 dismissal lore (AAS 52 rubric 507).
- **Private User Study State:** Unified SQLite sidecar (`library.state.v1` for bookmarks/progress/recording metadata + nullable `document_anchor` on existing `accompaniments` for revision-safe book/reference notes) and private IndexedDB stores for verified edition packages and user-recorded audio blobs. Read-only `helloword` legacy fallbacks guarantee zero data loss when upgrading from Play `2.37.42002`. Personal annotations and voice memos are never deleted by book removal, refund, or expiry, and export ungated forever.
- **Shared Public Asset Plane (`mba.robin`):** Content-addressed immutable cache for Kokoro-82M ONNX weights & voice embeddings (v3.0) and future `.zim` / LLM weights—shared automatically on Desktop, via opt-in SAF directory on Android Play, and origin-scoped on Web/PWA.
- **Fail-Closed Entitlement State:** Missing commerce configuration leaves all liturgy, Mass Reference, Kokoro TTS, and free included Haydock 100% functional while disabling paid checkout—never unlocking paid books when keys are absent.

---

## 5. Itemized, Enumerated Wave-by-Wave Realization Plan

Each wave ends with an explicit automated verification checkpoint before the next wave starts, ensuring transparent progress and review at every milestone.

### Wave 0 — Governance Documentation, Play Alignment, Rubric Fix & Upgrade Safety
- **0.1 Multi-Agent Decision Minutes & Report Sync:** Create the permanent decision ledger and discussion minutes in `DOCS/` recording all confirmed decisions, trade-off rationales, rejected alternatives, and the Anonymous Play Bookstore contract amendment; update the Revision 3 Markdown/Word report and interactive `/report.html` SPA to match.
- **0.2 All-Platform Package Identity (`mba.robin.helloword`):** Update Tauri identifier, Android Gradle `namespace`/`applicationId`, Kotlin `MainActivity` package/directory (deleting the stale `sanctissimissa` Java directory), Android `app_name` (`SanctissiMissa`), Windows package manifest, storage config defaults, build/release scripts, and About screen identifier.
- **0.3 Major Version Monotonic Bump (`3.0.<BUILD>`):** Stamp `3.0.<BUILD>` with `versionCode >= 300000` consistently across all version manifests and scripts so Play Console accepts the update above live `2.37.42002`.
- **0.4 In-Place Upgrade Storage Fallbacks (`2.37.x` → `3.0.x`):** Add non-destructive, read-only fallbacks for legacy `helloword` IndexedDB and `helloword.annotations.v1` storage keys (never creating absent databases or mutating legacy records) with unit tests proving exact backward compatibility.
- **0.5 1960 Liturgical Rubric Fixes (`CAL-5` & Dismissal Correction):** Implement Codex Rubricarum §111 commemoration filtering so I- and II-class Sundays omit IV-class commemorations (`rankNum <= 1.1`, e.g., Four Crowned Martyrs on Nov 8, 2026) while retaining valid II-class commemorations; apply the AAS 52 rubric 507 dismissal correction (*Ite, missa est* / *Benedicamus Domino* / *Requiescant in pace*) with unit tests.
- **0.6 Lite No-Inference Rust Default:** Switch Rust Cargo default features to `default = []` so `native-inference` (`llama-cpp-2`) is strictly opt-in for future Full builds and excluded from Lite v3.0 binaries.
- **0.7 Desktop Rail Collapse Polish:** Upgrade the desktop sidebar toggle glyph to Stitch's `⇤` / `⇥` control while keeping the pinned live date picker and full accessibility labels.
- **Wave 0 Review Gate:** Unit test suites green, build & lint clean, live Chromium check verifying `v3.0.x`, `mba.robin.helloword` in About, `2026-11-08` commemoration filtering, `⇤`/`⇥` toggle, and zero console errors.

### Wave 1 — Bookstore Entitlement & Signed-Package Backend Service (`BS-S1`–`BS-S5` + Anonymous Play Amendment)
- **1.1 Service Runtime, Strict Config & SQLite Schema:** Scaffold the standalone Node 24 TypeScript Bookstore service with strict environment validation, fail-closed `503 CONFIG_INCOMPLETE` readiness behavior, catalog validation, and WAL-mode SQLite schema (`accounts`, `events`, `event_targets`, `sources`, `snapshots`, `snapshot_history`).
- **1.2 Dual-Channel Identity & Anonymous Play Proof Verification:** Implement both (a) server-verified **Anonymous Play Billing / RevenueCat customer verification** for Android zero-sign-in clients (verifying Play purchase proof against RevenueCat v2 before issuing entitlements—never trusting a bare client ID) and (b) standard OIDC JWKS Bearer verification (`jose`) retained for optional Web/Desktop channels.
- **1.3 RevenueCat v2 REST Adapter & Reconciliation Bridge:** Implement paginated RevenueCat v2 customer active-entitlement, purchase, and subscription reads with sandbox/production isolation, permanent-beats-subscription precedence, overlapping-source refund protection, per-account serialization, and exponential retry scheduling.
- **1.4 Signed Webhook Intake & Ed25519 Cryptographic Engine:** Implement constant-time HMAC-SHA256 RevenueCat webhook verification with 300-second replay window and idempotent deduplication, deterministic canonical JSON serialization, and Ed25519 `PackageManifest` and `OfflineLicense` signing/verification.
- **1.5 Immutable Package Store, Range Streamer & `sign:edition` CLI:** Implement atomic, lock-protected edition signing/publication (`sign:edition` verifying rights evidence and source SHA-256 hashes), immutable revision storage, and authenticated HTTP `200`/`206`/`416` `Range` + `If-Range` ETag streaming.
- **1.6 HTTP Server Composition, Rate Limiting & Operations Runbook:** Wire all routes, strict CORS, per-account rate limits, graceful SIGTERM drain, `activate:check` merchant preflight command, and systemd unit template.
- **Wave 1 Review Gate:** Complete hermetic backend test suite (`config`, `identity/play-proof`, `repository`, `revenuecat`, `bridge`, `webhook`, `signing`, `packages`, `publish`, `server`) exits 0 on loopback with generated Ed25519/RSA fixtures.

### Wave 2 — Client Library Domain, Storage, Ingestion CLI, Ed25519 Installer & Shared Study Tools (`LS.01`–`LS.05`)
- **2.1 Catalogue & Publication Validator:** Implement domain types, accent-insensitive conjunctive search/filter across all 61 works, 8 collections, and 7 bundles, and strict publication-readiness checks (`canPublishEdition`) preserving Haydock's permanently free status.
- **2.2 Sidecar Library Store & Private Media Blob Store:** Implement serialized `LibraryStore` in existing Sidecar settings (with corrupt-JSON recovery backup & rollback on persist failure) and private IndexedDB blob storage for local user voice memos.
- **2.3 Edition Ingestion CLI & Anchor Relocation Engine:** Build deterministic UTF-8 code-point range ingestion and validation CLIs producing canonical plain-text `EditionContent` JSON, stable `book:<editionId>#<blockId>` reader mapping, and revision-safe anchor relocation (exact → explicit redirect + unique quote/prefix/suffix → explicit unresolved notice).
- **2.4 Verified Package Installer & Offline License Engine:** Build client API client, WebCrypto Ed25519 verifier, resumable `Range`/`If-Range` package installer with atomic IndexedDB active-revision switching, `included.json` offline free-edition loader, and `MAJOR.MINOR.BUILD` compatibility checks.
- **2.5 Shared Study Tools & Local Voice Notes:** Extend the shared `SectionReader` with optional revisioned `documentContext` and `studyTools` (bookmark toggle, CKEditor study notes using nullable `document_anchor` on existing `accompaniments`, and explicit-gesture `MediaRecorder` local voice notes with clean track release on route exit and ungated audio export).
- **Wave 2 Review Gate:** Hermetic client unit tests (`libraryCatalogue`, `libraryStore`, `libraryContent`, `libraryDownloads`, `libraryRecording`) 100% green.

### Wave 3 — Anonymous Play Billing Bridge, Web Channel Gate & Shared `mba.robin` Asset Storage (`LS.08`–`LS.09`)
- **3.1 Single Entitlement Authority & Explicit Offer Map:** Implement `EntitlementController` (exposing only stable lookup keys `reference_<editionId>` and `study_library_all`) backed by an explicit `offers.json` mapping table separating Google Play SKUs (`mba.robin.helloword`) from RevenueCat internal IDs—fail-closed when unconfigured.
- **3.2 Android Anonymous Play Billing Bridge:** Implement `PlayPurchaseAdapter`, Android-only Rust Tauri IPC commands (`commerce_configure`, `commerce_offers`, `commerce_purchase`, `commerce_restore`), and Kotlin `CommercePlugin` under `package mba.robin.helloword` wrapping RevenueCat Android SDK `>= 7.11` (non-consumable capable) with zero sign-in wall, distinct `success`/`pending`/`cancel`/`error` states, and automatic *Restore purchases*.
- **3.3 Strict Compile-Time Channel Isolation:** Enforce `VITE_COMMERCE_CHANNEL=play` on Play Android builds so `@revenuecat/purchases-js` and Web Billing/Stripe links are completely tree-shaken out of the Play AAB; route Web/Desktop builds cleanly through `VITE_COMMERCE_CHANNEL=web`.
- **3.4 Shared `mba.robin` Org Asset Storage Bridge:** Implement the shared public-asset resolver honoring Decision 22 (`orgNamespace() === 'mba.robin'`)—automatic shared folder on Desktop, optional Play-compliant Android SAF (`ACTION_OPEN_DOCUMENT_TREE`) folder picker with graceful app-private fallback, and origin-scoped storage on Web—ready for Kokoro-82M weights now and `.zim`/LLM weights in future releases.
- **Wave 3 Review Gate:** Entitlement/channel unit tests 100% green proving Play build excludes Web Billing, fail-closed missing keys, reconcile-before-grant, refund/overlap semantics, and shared-storage resolution.

### Wave 4 — Platform-Standard On-Device Kokoro-82M English TTS & Glowing Karaoke Word-Highlight
- **4.1 Kokoro-82M ONNX Engine & Asset Lifecycle:** Implement the shared on-device English TTS engine using **Kokoro-82M (ONNX Runtime Web q8 in browser/PWA + native Tauri audio bridge on Desktop/Android)** pulling weights from the shared `mba.robin` asset store with SHA-256 verification and cancelable sentence look-ahead synthesis.
- **4.2 Metered-Data Voice Consent Gate (~250 MB):** Detect network metering (`navigator.connection` / Android `ConnectivityManager`): auto-preload quietly on Wi-Fi with a calm indeterminate progress strip (*"Loading voice in the background…"* / *Pause*), and show the explicit **Download now / Wait for Wi-Fi** consent card on cellular/metered connections.
- **4.3 Word-Level Timing Alignment & Glowing Karaoke Renderer:** Emit exact word-span timestamps per synthesized English sentence and drive a reusable **glowing karaoke word-highlight renderer** inside the shared reading component so every English word lights up with a warm gold glow in lockstep with audio across **Holy Mass, Divine Office, Sacred Scripture, Mass Reference, and Bookstore/Library books**.
- **4.4 Persistent Docked Audio Mini-Player & Controls:** Add a calm persistent mini-player bar surviving route navigation with Play/Pause, `±15s` skip, `0.75×–2.0×` playback speed, sleep timer, active passage jump-back, and clean stop/cleanup on demand.
- **4.5 Honest Unavailable/Loading Recovery:** Surface clear one-tap download/retry states if audio hardware is busy or weights are not yet cached—never fabricating silent playback or crashing offline.
- **Wave 4 Review Gate:** Unit tests covering word-timestamp synchronization, metered-data gate state transitions, look-ahead cancellation, and karaoke highlight mapping + live browser verification of karaoke word glow & mini-player controls.

### Wave 5 — Bookstore, My Library, Book Reader & Mass Reference UI + Shell Integration (`LS.06`, `LS.07`, `CH5–CH6`, `LS.10`)
- **5.1 Bookstore View & Purchase Sheet (`LS.06`):** Mechanically adapt the frozen Stitch Bookstore layout & DOM IDs with 61 works / 8 collections / 7 bundles, accent-insensitive filters, provenance & preview inspector drawer, honest 4-state badges (`Free · included`, `Owned`, `Buy · [runtime price]`, `Coming soon`), Purchase Sheet with *Restore purchases*, and full keyboard/44px accessibility.
- **5.2 My Library & Download Manager (`LS.06`):** Adapt the frozen Stitch Library view showing included/owned/downloaded editions, real reading progress, bookmark/note counts, resumable download progress with cancel/retry, and *Remove downloaded text (keep personal notes)*.
- **5.3 Shared Library Book Reader (`LS.07`):** Adapt the frozen Stitch Book Reader TOC/notebook chrome and mount the existing `SectionReader` (with Kokoro-82M karaoke Listen controls, highlights, CKEditor study notes, bookmarks, and local voice memos), preserving monolingual English cleanly without a fake Latin column.
- **5.4 Mass Reference Guide — 37 Sourced Ceremonial Articles (`CH5–CH6`):** Author and validate all 37 articles (31 Mass station articles + 6 introductions, sourced to AAS 52 1960 Rubrics, AAS 50 1958 Instruction, CCC 1345–1355, and link-only Ordinary Form comparison), build searchable `MassReferenceView` reusing `SectionReader` + Kokoro-82M karaoke Listen + StudyTools, and link Mass Subway Map lore flyouts directly to their matching Reference articles.
- **5.5 Shell Routing, Deep Links & Orientation Update (`LS.10`):** Add `Bookstore`, `My Library`, `Book Reader`, and `Mass Reference` views to the shell rail (keeping the rail balanced and hiding the unrelated Mass progress strip on book/reference pages), implement strict `#/library/<edition>/<block>` and `#/reference/<article>/<block>` deep links with safe malformed-link recovery, stop active mic recording on route change, and extend the Lite Orientation tour cleanly.
- **5.6 Starter-Pack Free Haydock Inclusion:** Wire the verified free Haydock edition into `included.json` (zero network/sign-in needed) so My Library and Book Reader have immediate real content out of the box.
- **Wave 5 Review Gate:** Full automated test suite, `compile_applet` + `lint_applet` clean, and full live headless Chromium verification across Mass, Office, Scripture, Bookstore, My Library, Book Reader, Mass Reference, Kokoro Karaoke UI/mini-player, all 16 themes, mobile/tablet viewports, and zero console errors.

### Wave 6 — Operator Provisioning, Content Signing & Final 12-Domain Check-Pass Rubric (Outside Container)
- **6.1 Play Console Track Audit:** Inspect Play Console → `mba.robin.helloword` → *App Bundle Explorer* to verify highest historical `versionCode` across all tracks is strictly below `300000`.
- **6.2 Deploy Bookstore Service:** Provision Node 24 host behind HTTPS, configure RevenueCat v2 keys, HMAC webhook, and Ed25519 signing keypair, and pass `npm run activate:check`.
- **6.3 Link `mba.robin.helloword` in RevenueCat & Create Play SKUs:** Connect the `mba.robin.helloword` Google Play app in RevenueCat, create concise Play Console one-time non-consumable SKUs (plus optional `study_library_all` subscriptions), and populate `content/library/offers.json`.
- **6.4 Rights-Review & Sign Launch Starter Pack:** Complete human `EditionReview` and run `ingest-edition` + `sign:edition` for Free Haydock (`C002`) + 3–5 flagship paid public-domain works (*Catena Aurea*, *Confessions*, *Imitation of Christ*, *Catechism of the Council of Trent*, *Holy Sacrifice of the Mass*), then flip their backend catalog state to `ready`.
- **6.5 Ingest Canonical Liturgical Corpus:** Build production `assets/missal.db` from `VENDORED/divinum-officium/` (`npm run ingest`) and pass online `scripts/verify-calendar.mjs` (including `2026-11-08`–`29`).
- **6.6 Build & Verify Signed Play AAB + Native Symbols:** Compile release AAB with `VITE_COMMERCE_CHANNEL=play` and the registered `mba.robin.helloword` upload keystore; verify `aapt2` badging (`name='mba.robin.helloword'`, `label='SanctissiMissa'`, `versionCode >= 300000`), `apksigner` SHA-256, `readelf` 16 KB ELF page alignment, DWARF debug symbols zip, and zero Web Billing/Stripe/LLM bundles.
- **6.7 Update Play Store Listing & Data Safety:** Update screenshots, title/release notes, and Data Safety (*Purchase history* only — no account creation, no Account Deletion requirement triggered).
- **6.8 Physical Android Device Qualification (`adb screenrecord`):** Run live in-place upgrade from Play `2.37.42002` → `3.0.x` verifying zero data loss; run anonymous sandbox Play purchase → signed Ed25519 download → airplane-mode read → *Restore purchases* → refund reconciliation keeping user notes; test Kokoro-82M cellular consent gate, glowing karaoke word-highlight, SAF shared `mba.robin` folder, and Mass Reference.
- **6.9 Internal Testing → Pre-Launch Report → Staged Production Rollout:** Archive all 12-domain Check-Pass Rubric stills, screencasts, and logs (`SHIP-READY` verdict), pass Play Pre-Launch Report with 0 crashes/ANRs, and roll out `10% → 50% → 100%`.
