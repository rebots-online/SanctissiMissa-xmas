# SanctissiMissa → Hello, Word (`mba.robin.helloword`) v3.0 Release Alignment, Stitch-vs-Local Audit, Functional Bookstore Specification & Realization Plan, and Final-Build Check-Pass Rubric

**Date:** 2026-12-06 (Revision 3 — Final Locked v3.0 Scope; see `DOCS/MINUTES-AND-DECISIONS-v3.0-2026-12-06.md` for full minutes & rationales)  
**Audited Local Build:** `SanctissiMissa` v`1.66.30030` → **`3.0.<BUILD>`** (`versionCode >= 300000`, `identifier: mba.robin.helloword`)  
**Live Google Play Baseline:** `Hello, Word: Latin Mass Missal` (`https://play.google.com/store/apps/details?id=mba.robin.helloword`) — Live version **`2.37.42002`**, updated Oct 18, 2026, Android 7.0+ (`minSdk 24`)  
**Audited Google Stitch Project:** `https://stitch.google.com/projects/7192660594233084032` (*"SanctissiMissa — BACKUP AS AT 8 nov2026 - Library, Bookstore, Gregorian Chant & Mass Reference"*, 19 frames) + Frozen Exports (`LIBS/UI/STITCH/sanctissimissa-library-20260913/`, `LIBS/UI/STITCH/baseline-ui-library/`)

**Final Confirmed Operator Decisions for v3.0 (`DOCS/MINUTES-AND-DECISIONS-v3.0-2026-12-06.md`):**
1. **Package Identity & Org Storage:** Align **all platforms** to **`mba.robin.helloword`** while preserving **`orgNamespace() === 'mba.robin'`** for shared public assets (Kokoro-82M weights now; `.zim` & LLM weights later).
2. **Android Launcher Label (`app_name`):** **`SanctissiMissa`**.
3. **Edition Posture:** **`-Lite` (no AI/LLM inference)** — Companion chat, model downloads, and default `llama-cpp-2` excluded (`Cargo.toml` `default = []`).
4. **v3.0 Expansion Scope:** **Include** Functional Bookstore (Free Haydock + 3–5 flagship paid public-domain books at launch), **On-Device Kokoro-82M English TTS with glowing karaoke word-highlight EVERYWHERE English reads**, and **37-article Mass Reference Guide**. **Defer** Gregorian Chant Workspace (`CH1–CH4`) and Cloud/Firebase Sync past v3.0.
5. **Account & Commerce Model:** **Anonymous Play Billing on Android with zero sign-in required** (`VITE_COMMERCE_CHANNEL=play`, RevenueCat Android SDK `>= 7.11`) — preserves live Play *"No sign-in required"* brand identity and avoids triggering Play's Account Deletion Policy; Bookstore backend amended to verify Play/RC anonymous purchase proof server-side before issuing Ed25519 licenses and signed packages.

---

## Executive Summary (Logical Sequence: Findings → Analysis → Plan → Sign-Off → Execute → Review)

1. **Google Play Alignment (`mba.robin.helloword` → `3.0.<BUILD>`):** Shipping this codebase as the next update to `mba.robin.helloword` (live at `2.37.42002`) requires **major-incrementing to `3.0.<BUILD>` (`versionCode >= 300000`)**, switching all manifests/Gradle/Kotlin/Tauri/scripts to `mba.robin.helloword`, signing with the exact registered `mba.robin.helloword` Play App Signing upload key, adding read-only `helloword` storage migration fallbacks for existing `2.37.x` users, fixing the 1960 Sunday commemoration defect (`CAL-5`), and updating Play Data Safety + Account Deletion declarations to reflect the newly functional Bookstore.
2. **Stitch vs. Local Audit (28 Features):** Local `src/` already implements **19 working core liturgical, study, exegesis, and reliability features** absent from the Nov 8 Stitch canvas, while all **19 frames of the Nov 8 Stitch project** (Bookstore, My Library, Book Reader, Audiobook Player, Gregorian Chant, Mass Reference, Account & Sync) are **0% wired** in `src/`.
3. **Functional Bookstore Specification & Realization Plan (Part 3):** The repository already holds binding architecture contracts (`DOCS/ARCHITECTURE/library-study-20260913.md`, `DOCS/ARCHITECTURE/bookstore-service-20260913.md`), a 61-work / 8-collection / 7-bundle catalogue seed (`content/library/catalogue.seed.json`), 70 RevenueCat entitlements + 80 products (`content/library/commerce.seed.json`), and 5 frozen Stitch HTML exports (`LIBS/UI/STITCH/sanctissimissa-library-20260913/`), **but `0 / 15` implementation tasks (`BS-S1`–`BS-S5`, `LS.01`–`LS.10`) have been coded**, and **0 editions are rights-signed `ready` packages yet**. Part 3 maps the exact gap, resolves all **5 `mba.robin.helloword` namespace collisions**, and provides a wave-by-wave engineering + operator plan from current repo to live Play/Web Bookstore.
4. **Final-Build Check-Pass Rubric (Part 4):** 12 mandatory non-waivable verification domains with explicit proof artifacts (screencasts, stills, CLI logs), now with Bookstore (`BS-1`–`BS-6`) promoted to blocking v3.0 gates.

---

# Part 1: Google Play Update Alignment (`mba.robin.helloword` v3.0)

## 1.1 Current State vs. Target Play Store Baseline

| Attribute | Live Google Play Listing (`mba.robin.helloword`) | Current Local Repository (`SanctissiMissa`) | Confirmed Target for v3.0 Release |
|---|---|---|---|
| **Play Store URL** | `.../details?id=mba.robin.helloword` | Separate fork identity | Same listing (`mba.robin.helloword`) |
| **Android `applicationId` & `namespace`** | `mba.robin.helloword` | `mba.robin.sanctissimissa` | **`mba.robin.helloword`** across **all platforms** (Tauri, Gradle, Kotlin, MSIX, scripts) |
| **Android Launcher Label (`app_name`)** | *Hello, Word: Latin Mass Missal* | *SanctissiMissa* | **`SanctissiMissa`** (confirmed) |
| **Version Name (`versionName`)** | **`2.37.42002`** (Oct 18, 2026) | `1.66.30030` | **`3.0.<BUILD>`** (major increment `2.x` → `3.0`) |
| **Android `versionCode`** | `>= 200037` (verify exact max across all Play Console tracks) | `100066` (**REJECTED by Play**) | **`300000+`** via `stamp-version.mjs` (`MAJOR * 100000 + MINOR`) |
| **`minSdk` / `targetSdk`** | Android 7.0+ (`minSdk 24`) | `minSdk 24` / `targetSdk 36` | Keep `minSdk 24`, `targetSdk 36` + verify 16 KB ELF alignment |
| **Signing Key** | Registered `mba.robin.helloword` Play App Signing upload key | `keystore.properties` (local) | **Must sign with `mba.robin.helloword` upload key** |
| **Data Safety & Privacy Policy** | *No data collected · No data shared*; *"No sign-in required (or even possible!)"* | Lite UI has no inference; Bookstore not yet wired | **MUST UPDATE** for v3.0 Functional Bookstore: disclose *Purchase history* + opaque *Account/User IDs* for optional Bookstore sign-in/sync, add mandatory **in-app + web Account Deletion** flow, and revise listing copy to *"Daily Mass/Office/Scripture work 100% offline with zero sign-in; optional sign-in unlocks Bookstore & cross-device restore."* |
| **Payments Compliance (Play AAB)** | No IAP currently | Unwired | **Play Billing ONLY** in Play AAB (`VITE_COMMERCE_CHANNEL=play` strips `@revenuecat/purchases-js` / Web Billing / Stripe links at build time) |

## 1.2 Critical Engineering Analysis & Risks

1. **`versionCode` Monotonicity Trap:** `scripts/stamp-version.mjs` uses `MAJOR * 100000 + MINOR`. Because live Play is `2.37.42002` (`versionCode >= 200037`), bumping `1.66` to `2.0` (`200000`) would still be rejected. Jumping directly to **`MAJOR = 3`** (`3.0.<BUILD>`, `versionCode = 300000+`) guarantees monotonicity—pending Play Console *App Bundle Explorer* confirmation that no internal/closed track ever used `>= 300000`.
2. **In-Place User Data Preservation (`2.37.42002` → `3.0.x`):**
   - Native SQLite `app_data_dir/sidecar.db` is preserved automatically when `applicationId` stays `mba.robin.helloword`.
   - WebView `IndexedDB` (`src/core/accompaniment/store.ts`) currently falls back from `sanctissimissa` → `standroidsmissal` ONLY (misses `helloword`).
   - `localStorage` (`src/core/annotations/store.ts`) currently falls back from `sanctissimissa.annotations.v1` → `standroidsmissal.annotations.v1` ONLY (misses `helloword.annotations.v1`).
   - **Fix:** Add read-only fallback checks for `helloword` IndexedDB (using `idbOpen(name, false)` so absent DBs are never created) and `helloword.annotations.v1` `localStorage`, then verify via live `adb install -r` over `2.37.42002`.
3. **1960 Liturgical Rubric Defect (`CAL-5`):**
   - `2026-11-08` correctly computes `Tempora/PentEpi5-0` (5th Sunday after Epiphany resumed, Class II, green).
   - However, `src/core/data/liturgicalDay.ts` (lines 188–190) currently includes ALL non-winning `sancti` with `rankNum > 0` in `commemorations`—erroneously emitting IV-class `Sancti/11-08` (Four Crowned Martyrs, `rankNum: 1.1`) on a II-class Sunday despite 1960 Codex Rubricarum §111 omitting IV-class commemorations at Mass on I- and II-class Sundays.
   - **Fix:** Introduce `resolveCommemorations(winner, candidates)` in `src/core/calendar/precedence.ts`, wire it into `liturgicalDay.ts`, and lock it with unit tests in `tests/computus.test.ts`.
4. **Corpus Integrity (Real `assets/missal.db` vs. Preview Bootstrap):** Production AABs must always compile with `assets/missal.db` ingested from `VENDORED/divinum-officium/` (`npm run ingest`), never `scripts/bootstrap-db.mjs`.
5. **Lite No-Inference Binary Hygiene:** `src-tauri/Cargo.toml` currently has `default = ["native-inference"]`, which still compiles `llama-cpp-2` into default builds even after removing Companion UI. Changing to `default = []` makes `native-inference` strictly opt-in for Full builds, cutting native `.so` size and startup overhead for Lite v3.0.

## 1.3 Play Alignment Action Checklist

### A. Version & Package Identity Alignment (All Platforms → `mba.robin.helloword`)
- [ ] **A1.** Inspect Play Console → `mba.robin.helloword` → *App Bundle Explorer* for highest historical `versionCode` across all tracks.
- [ ] **A2.** Stamp major version **`3.0.<BUILD>`** (`versionCode >= 300000`) across `version.txt`, `version.json`, `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and `Package.appxmanifest`.
- [ ] **A3.** Align package identifier to **`mba.robin.helloword`** across:
  - `src-tauri/tauri.conf.json` (`identifier`, `bundle.android.versionCode`)
  - `src-tauri/gen/android/app/build.gradle.kts` (`namespace`, `applicationId`)
  - Move `MainActivity.kt` from `java/mba/robin/sanctissimissa/` → `java/mba/robin/helloword/` (`package mba.robin.helloword`), remove stale `sanctissimissa` directory
  - `src-tauri/gen/android/app/src/main/res/values/strings.xml` (`app_name = SanctissiMissa`)
  - `Package.appxmanifest` (`Name="mba.robin.helloword"`, `Version="3.0.0.0"`)
  - `scripts/stamp-version.mjs`, `scripts/collect-artifacts.mjs`, `scripts/generate-storage-config.mjs`, `.env.example`, `vite.config.ts`, `src/core/storage/root.ts`, `src/content/about.ts`, `config/asset-storage.generated.json`
- [ ] **A4.** Update OIDC native deep-link scheme from `mba.robin.sanctissimissa://auth/callback` → **`mba.robin.helloword://auth/callback`** in `AndroidManifest.xml`, `IdentityController`, and OIDC provider configuration.

### B. Upgrade Safety, Rubric Accuracy & Lite Hygiene
- [ ] **B1.** Add read-only `helloword` IndexedDB & `helloword.annotations.v1` `localStorage` fallbacks + unit tests in `tests/forkStorage.test.ts`.
- [ ] **B2.** Implement 1960 Sunday commemoration filter (`CAL-5`) in `precedence.ts` / `liturgicalDay.ts` + tests in `tests/computus.test.ts`.
- [ ] **B3.** Set `default = []` in `src-tauri/Cargo.toml` so `-Lite` excludes `llama-cpp-2` by default; ensure `@mlc-ai/web-llm` is excluded from Lite web bundles.
- [ ] **B4.** Ingest canonical production `assets/missal.db` from `VENDORED/divinum-officium/` and pass online `scripts/verify-calendar.mjs` (including Nov 8/15/22/29, 2026).

### C. Signing, Play Console Policy & Staged Rollout
- [ ] **C1.** Configure `mba.robin.helloword` upload keystore (`keystore.properties`, gitignored) and verify SHA-256 against Play Console → *App integrity*.
- [ ] **C2.** Verify `aapt2 dump badging`, `apksigner verify`, `readelf -l` (16 KB ELF page alignment on `arm64-v8a` & `x86_64`), and DWARF native debug symbols zip.
- [ ] **C3.** Update Play Store Listing copy, screenshots, **Data Safety** (Purchase history + Account IDs for optional Bookstore sign-in), **Privacy Policy URL**, and **Account Deletion** flow (in-app + web URL).
- [ ] **C4.** Execute physical-device `2.37.42002` → `3.0.x` in-place upgrade test (`adb screenrecord`), pass Internal Testing Pre-Launch Report (0 crashes/ANRs), then staged rollout (`10% → 50% → 100%`).

---

# Part 2: Complete Interface & Feature Audit — Local App vs. Google Stitch (28 Features)

## 2.1 Structural Finding: Why Local & Stitch Diverged
- **Local React App (`src/`):** Implements **19 working daily liturgical, exegesis, study, theming, and reliability features** derived from the July 2026 baseline Stitch project (`9785949261255837034`) plus substantial engineering additions (Map Strip, Annotations Index, Presentation Tray, 8×2 Dark/Light themes, Guided Lite Orientation, Share Plaque, PWA self-update).
- **Nov 8 Stitch Project (`7192660594233084032`, 19 frames):** Represents an **expansion workspace** (Bookstore, My Library, Book Reader + Voice Notes, Catena Aurea Audiobook + Metered-Data Voice Gate, 4-state Gregorian Chant Workspace, 37-article Mass Reference Guide, Account & Sync). **0% of these 19 screens are wired in `src/` yet.**
- **Internal Stitch Rail Drift:** Frames 2/3/6/8 use a clean 12-item rail (folding *My Books* inside *Bookstore*, with `⇤`/`⇥` collapse), whereas Frames 4/10–13/17–19 expand to 14 items (separating *My Library*, *Chant*, *Mass Reference*, dropping *Help · About* on several frames).

## 2.2 Master 28-Feature Comparison Matrix

| # | Feature / Surface | Local (`src/`) | Stitch Base (July) | Stitch Live (Nov 8) | Gap / Difference | Better UX & Rationale |
|---|---|---|---|---|---|---|
| **1** | **Nav Rail & Shell Layout** | 10 items, `☰` toggle, live date picker pinned in footer | 9–10 items + day chip | 12–14 items, `⇤`/`⇥` collapse, no live date picker in footer | Rail collapse glyph & missing Bookstore/Library routes | **Hybrid:** Keep Local's pinned live date picker; adopt Stitch's `⇤`/`⇥` collapse; keep rail ≤12 items by avoiding redundant destinations. |
| **2** | **Pinned Horizontal Map Strip** | **Built** (`MapStrip.tsx`) | Partial | Absent | Major local-only spatial progress bar | **Local is far better UX:** Instant liturgical orientation from any view (hide on non-liturgical Book Reader per LS.10). |
| **3** | **Holy Mass — Vertical Subway Map** | **Built** (`SubwayMap.tsx`) | Designed | Nav link only | Dynamic seasonal routing + live lore popovers built locally | **Local is superior.** |
| **4** | **Missal Reader (Bilingual)** | **Built** (`ReaderView.tsx`, `SectionReader.tsx`) | Designed | Nav link only | Shared highlight/annotation/exegesis engine built locally | **Local is superior** (and Bookstore's `LibraryReader` MUST reuse `SectionReader`). |
| **5** | **Perpetual Calendar** | **Built** (`CalendarView.tsx`) | Designed | Nav link only | Live computus, homily chips, drag-paint theme spans | **Local is superior.** |
| **6** | **Divine Office (8 Hours)** | **Built** (`OfficeView.tsx`, `OfficeHourMap.tsx`) | Designed | Nav link only | All 8 canonical hours + part-station rail | **Local is superior.** |
| **7** | **Sacred Scripture (73 Books)** | **Built** (`BibleView.tsx`, `ScriptureAtlas.tsx`) | Designed | Nav link only | Vulgate + Douay-Rheims + alternating chapter stack + atlas | **Local is superior.** |
| **8** | **Exegesis / Meaning Inspector** | **Built** (`MeaningPanel.tsx`) | Chrome state | Hinted in Frame 10 (*+ Insert in Homily*) | Local has FTS5 + vector SVG; Stitch adds *+ Insert in Homily* | **Local + Stitch shortcut:** Add *+ Insert in Homily* to `MeaningPanel`. |
| **9** | **Journal & Sidecar** | **Built** (`JournalView.tsx`, `JournalSidecar.tsx`) | Designed | Nav link only | Unified SQLite `Accompaniment` sidecar + CKEditor | **Local is superior.** |
| **10** | **Homily Planner** | **Built** (`HomilyPlanner.tsx`) | Designed + list view | Nav link only | Local base+year recycling; Base Stitch had multi-homily filter table | **Tie / Complementary.** |
| **11** | **Annotations Index** | **Built** (`AnnotationIndex.tsx`) | Missing | Nav link only (no screen) | Complete highlight/note index built locally | **Local is clearly better.** |
| **12** | **Presentation Tray** | **Built** (`TrayPanel.tsx`) | Mentioned | Missing | Mass form, 5 role lenses, rubrics toggle, bundled fonts | **Local is clearly better.** |
| **13** | **Theme System (8×2 + Glass)** | **Built** (`ThemePicker.tsx`) | Spec only | Light parchment only | Full dark mode + orthogonal daily liturgical accent | **Local is superior** (essential for dimly lit churches). |
| **14** | **Settings (6 Tabs)** | **Built** (`SettingsView.tsx`) | Designed | Nav link only | Live Appearance, Missal, Account, Library, Journal, Sync | **Local is cleaner** (integrate Bookstore sign-in/restore cleanly into Account & Bookstore). |
| **15** | **Help · About + Lightbox** | **Built** (`AboutView.tsx`) | Designed | Nav link only | Media montage, 2× zoom/pan lightbox, DO attribution | **Parity.** |
| **16** | **Guided Orientation (Lite)** | **Built** (`OrientationGuide.tsx`) | Missing | Missing | 5-step tour with `Start` / `Dismiss` / `Later` | **Local is clearly better** (add Bookstore step once wired). |
| **17** | **Share-Passage Plaque** | **Built** (`ShareLanding.tsx`) | Missing | Missing | `#/s/<payload>` engraved bilingual quote card | **Local is clearly better.** |
| **18** | **Export (HTML/MD/JSON) & Print** | **Built** (`src/core/export/`) | Mentioned | Adds PDF receipt/folio | Browser print CSS + 3 structured formats | **Local for Mass/Office; print-to-PDF CSS for books/reference.** |
| **19** | **PWA Self-Update & Diagnostics** | **Built** (`pwaUpdate.ts`, `DiagnosticsWindow.tsx`) | Missing | Missing | Safe idle auto-update + draft protection | **Local is clearly better.** |
| **20** | **Bookstore › Catalogue** | **0% wired** (seeds & frozen HTML only) | Early mockup | **Designed** (Frames 2, 7, 20) | **MANDATORY FOR v3.0:** 61 works, 8 collections, 7 bundles, runtime price slots, provenance & preview drawer | **Stitch Frame 2 + `LS.06` contract:** Clear *Free · included* (Haydock) vs *Owned* vs *Buy · [runtime price]* vs *Coming soon*. |
| **21** | **Bookstore › Purchase Sheet** | **0% wired** | Missing | **Designed** (Frame 5) | **MANDATORY FOR v3.0:** Honest terms, permanent offline ownership, *Restore purchases*, channel-gated checkout | **Stitch Frame 5 is strong UX** (zero dark patterns; surfaces *Restore purchases* prominently). |
| **22** | **My Library (Personal Corpus)** | **0% wired** | Missing | **Designed** (Frames 10, 11) | **MANDATORY FOR v3.0:** Acquired/free/downloaded books, resume progress, download manager, remove text keeping notes | **Consolidate smartly:** Expose *My Library* & *Bookstore* cleanly (per `LS.06`/`LS.10`) without duplicating book cards awkwardly. |
| **23** | **Library Book Reader & Voice Notes** | **0% wired** | Missing | **Designed** (Frame 4) | **MANDATORY FOR v3.0 (`LS.05`/`LS.07`):** Book TOC, monolingual/bilingual `SectionReader`, bookmarks, sidecar notes, optional local audio memos | **Reuse Local's `SectionReader`** (never build a second reader or second annotation DB). |
| **24** | **Catena Aurea Audiobook Player** | **0% wired** | Missing | **Designed** (Frames 3, 6, 8) | **Deferred past v3.0** unless scoped in: English TTS engine, 4-Gospel tree, single-sentence gold highlight, mini-player | **Stitch is exemplary UX** for a dedicated Audio wave. |
| **25** | **Metered-Data Voice Gate (~250 MB)** | **0% wired** | Missing | **Designed** (Stitch prompt) | **Deferred with Audiobook:** Silent Wi-Fi load, explicit cellular consent card | **Stitch is exemplary UX** when TTS ships. |
| **26** | **Gregorian Chant Workspace (4 States)** | **0% wired** | Missing | **Designed** (Frames 12, 13, 17, 18) | **Recommend deferring (`CH1–CH6`) past v3.0** so Bookstore v3.0 isn't blocked by chant score/audio clearances | **Stitch is rich for choirmasters**, but dense—needs Basic Cantor vs. Director disclosure. |
| **27** | **Mass Reference Guide (37 Articles)** | **0% wired** | Missing | **Designed** (Frame 19) | **Recommend deferring (`CH5–CH6`) past v3.0** until all 37 articles pass liturgical review | **Stitch 7-tab structure is very strong**; best linked directly from Subway Map flyouts. |
| **28** | **Account & Entitlement Sync** | **0% wired** (Settings Account ungated) | Missing | **Designed** (Frames 9, 14–16) | **Required subset for v3.0 Bookstore (`LS.08`):** OIDC PKCE sign-in, `rcAppUserId` binding, *Restore purchases*, **Account Deletion** (Play mandatory). Defer hosted AI credits & vouchers (`-Lite`). | **Stitch Frame 16's calm sync card** (minus AI credits) fits `-Lite` Bookstore cleanly. |

---

# Part 3: Comprehensive Bookstore Functional Specification & End-to-End Realization Plan (v3.0 Mandatory Scope)

## 3.1 Honest Baseline: What Exists Today vs. What Must Be Built

| Layer | What Already Exists in Repo (Ground Truth) | What Is Missing (`0%` Coded Today) |
|---|---|---|
| **Editorial Catalogue** | `content/library/catalogue.seed.json` — 61 works (`C001`–`C061`), 8 prayer collections, 7 bundles; all `publication: "candidate"` | `src/core/library/{types,catalogue,viewState,versions}.ts`; `editions.json`, `bundles.json`, `included.json`; `scripts/library/{ingest-edition,validate-editions}.mjs`; **rights-reviewed, ingested `edition.json` files (currently 0 ready editions!)** |
| **Commerce Provisioning** | `content/library/commerce.seed.json` — **70 RevenueCat entitlements (`entl...`)** & **80 products (`prod...`)** recorded Sept 17 under `mba.robin.sanctissimissa`; Haydock (`C002`) permanently free | `content/library/offers.json` mapping `rcProductId` ↔ Play Console SKUs (`mba.robin.helloword`) & Web Billing offerings; **Play Console products created inside `mba.robin.helloword` + linked to RevenueCat** |
| **Bookstore Backend (`services/bookstore/`)** | Binding spec `DOCS/ARCHITECTURE/bookstore-service-20260913.md` & tasks `BS-S1`–`BS-S5` | **Entire `services/bookstore/` service does not exist:** Node 24 HTTP server, OIDC JWT verifier (`jose`), SQLite ledger/queue, RevenueCat v2 REST adapter, HMAC webhook receiver, Ed25519 manifest/license signer, Range/ETag package server, `sign:edition` CLI, systemd unit + VPS deployment |
| **Client Identity & Checkout (`LS.08`–`LS.09`)** | Binding spec `DOCS/ARCHITECTURE/library-study-20260913.md` | `src/core/entitlements/{identity,api,license,purchases,play,index}.ts`; npm deps `@revenuecat/purchases-js`, `oidc-client-ts`, `@tauri-apps/plugin-{opener,deep-link}`; Rust `src-tauri/src/commerce.rs`; Android `CommercePlugin.kt` (`mba.robin.helloword`) with RC Android SDK `>= 7.11` |
| **Client Storage, Installer & Study Tools (`LS.02`–`LS.05`)** | Existing `SidecarDb` (`src/core/accompaniment/store.ts`) & `SectionReader` (`src/ui/SectionReader.tsx`) | `LibraryStore` (`library.state.v1` in Sidecar), `LibraryMediaStore` (IDB `*.library.media.v1`), `EditionInstaller` (IDB `*.library.packages.v1` with Ed25519 WebCrypto verify, HTTP 206 resume, SHA-256 atomic activation), `RecordingController`, `StudyTools`, `RecordingPanel`, `document_anchor TEXT` migration on `accompaniments` |
| **UI & Shell (`LS.06`, `LS.07`, `LS.10`)** | 5 frozen Stitch HTML specimens in `LIBS/UI/STITCH/sanctissimissa-library-20260913/` (`bookstore.html`, `library.html`, `reader.html`) | `src/ui/library/{BookstoreView,LibraryView,LibraryReader,StudyTools,RecordingPanel,viewTypes}.tsx`, `library.css`, shell routes (`library`, `bookstore`, `book-reader`), `#/library/<editionId>/<blockId>` deep links |

## 3.2 Five Critical Namespace Collisions (`mba.robin.helloword` × Bookstore Contract)

Aligning all platforms to **`mba.robin.helloword`** requires five explicit amendments to the September 13/17 Bookstore contract (which was written for `mba.robin.sanctissimissa`):

1. **Native OIDC Deep-Link Redirect URI (`LS.09`):** Change callback URI from `mba.robin.sanctissimissa://auth/callback` → **`mba.robin.helloword://auth/callback`** in `AndroidManifest.xml`, Tauri deep-link capability, `IdentityController`, `.env.example`, and the OIDC issuer client registration.
2. **Android Kotlin Plugin Package (`LS.09`):** Place `CommercePlugin.kt` in `src-tauri/gen/android/app/src/main/java/mba/robin/helloword/CommercePlugin.kt` (`package mba.robin.helloword`), matching `MainActivity.kt`.
3. **Google Play Billing App & SKU Linkage (`BI.4a` + `offers.json`):**
   - RevenueCat internal `rcEntitlementId` (`entl...`, 70 IDs) and Web Billing `rcProductId` (`prod...`, 80 IDs) in `commerce.seed.json` remain reusable inside the existing RevenueCat project.
   - **However**, Google Play Billing SKUs belong strictly to the **`mba.robin.helloword`** app in Play Console. Operator must link the **`mba.robin.helloword`** Google Play app inside RevenueCat, create Play Console one-time non-consumable products (and optional `study_library_all` subscriptions) inside `mba.robin.helloword`, and record the explicit Play SKU ↔ `rcProductId` ↔ `rcEntitlementId` mapping in `content/library/offers.json` (note: keep Play SKU IDs concise `<= 40` chars for subscriptions, e.g., `book_catena_aurea_en`, `sub_study_library_monthly`).
4. **Play Store Data Safety, Privacy Policy & Mandatory Account Deletion:**
   - Because `bookstore-service-20260913.md` requires OIDC sign-in before purchasing paid editions (so ownership is durable and restorable across devices/platforms), Google Play requires:
     - **Updated Data Safety Form:** Disclose *Purchase history* (Financial info) and opaque *User IDs* (`sm_<sha256>`, App functionality / Account management); still zero ads, zero third-party ad tracking, zero sharing with data brokers.
     - **Mandatory Account Deletion Flow (Google Play Policy):** Both an **in-app "Delete Account & Cloud Records"** action (calling a new `DELETE /v1/account` endpoint on `services/bookstore/` or OIDC-linked deletion workflow that erases account mapping/tokens while preserving local on-device notes) AND a **public Web Account Deletion URL** listed in Play Console.
     - **Updated Store Listing Description:** Remove *"No sign-in required (or even possible!)"*; replace with *"Core Missal, Divine Office, Sacred Scripture, and Journal work 100% offline with zero sign-in. Sign in optionally to purchase permanent offline books and restore your library across devices."*
5. **Strict Compile-Time Play Payments Channel Gate (`VITE_COMMERCE_CHANNEL=play`):**
   - The Google Play AAB MUST compile with `VITE_COMMERCE_CHANNEL=play`, which tree-shakes `@revenuecat/purchases-js`, Web Billing, and any external checkout URLs completely out of the Play binary. All Android Play purchases route exclusively through `CommercePlugin.kt` → RevenueCat Android SDK (`>= 7.11.0`, non-consumable capable) → Google Play Billing.
   - Web (`sanctissimissa.surge.sh` / PWA) and direct Desktop builds compile with `VITE_COMMERCE_CHANNEL=web` using `@revenuecat/purchases-js` (RevenueCat Web Billing + Stripe).

## 3.3 Target End-to-End Bookstore Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                     CLIENT (React + Tauri · mba.robin.helloword)             │
│                                                                              │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────────────────────────┐  │
│  │ BookstoreView│   │ LibraryView  │   │ LibraryReader (reuses            │  │
│  │ (Catalogue,  │   │ (My Books,   │   │ SectionReader + StudyTools +     │  │
│  │  Provenance, │   │  Downloads,  │   │ RecordingPanel + Sidecar Notes)  │  │
│  │  Purchase)   │   │  Resume)     │   └──────────────────────────────────┘  │
│  └──────┬───────┘   └──────┬───────┘                    ▲                    │
│         └──────────────────┼────────────────────────────┘                    │
│                            ▼                                                 │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │  EntitlementController (Single Authority · lookupKeys only)            │  │
│  │   ├─ IdentityController (OIDC Auth-Code PKCE S256 · no password DB)    │  │
│  │   ├─ PurchaseController                                                │  │
│  │   │    ├─ VITE_COMMERCE_CHANNEL=play → PlayPurchaseAdapter             │  │
│  │   │    │     → Tauri commerce.rs → CommercePlugin.kt → RC Android SDK  │  │
│  │   │    └─ VITE_COMMERCE_CHANNEL=web  → WebPurchaseAdapter              │  │
│  │   │          → @revenuecat/purchases-js (RC Web Billing / Stripe)      │  │
│  │   ├─ EditionInstaller (WebCrypto Ed25519 verify + HTTP 206 Resume +    │  │
│  │   │    SHA-256 atomic swap → IDB *.library.packages.v1 + included.json)│  │
│  │   └─ LibraryStore (SidecarDb library.state.v1) + LibraryMediaStore     │  │
│  └──────────────────────────┬─────────────────────────────────────────────┘  │
└─────────────────────────────┼────────────────────────────────────────────────┘
                              │ HTTPS + Bearer Access JWT (no cookies)
                              ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│             BOOKSTORE SERVICE (services/bookstore/ · Node 24)                │
│  GET  /healthz · /readyz · /v1/identity · /v1/entitlements                   │
│  POST /v1/reconcile · /v1/license · /v1/webhooks/revenuecat (HMAC-SHA256)    │
│  GET|HEAD /v1/packages/:editionId/:revision/{manifest,content} (Range/ETag)  │
│  DELETE /v1/account (Play Policy account-deletion endpoint — v3.0 addition)  │
│                                                                              │
│  ┌────────────────┐  ┌─────────────────────────┐  ┌───────────────────────┐  │
│  │ OIDC JWKS      │  │ EntitlementSyncBridge   │  │ PackageStore +        │  │
│  │ Verifier (jose)│  │ (SQLite WAL Ledger +    │  │ Ed25519 Signer        │  │
│  │ → sm_<sha256>  │  │  RC v2 REST Reconciler) │  │ (sign:edition CLI)    │  │
│  └────────────────┘  └────────────┬────────────┘  └───────────────────────┘  │
└───────────────────────────────────┼──────────────────────────────────────────┘
                                    ▼
             RevenueCat v2 API + Webhooks ◄──► Google Play Billing / Stripe
```

## 3.4 Functional Specifications (What v3.0 Bookstore Must Do)

1. **Catalogue Discovery & Honest Publication States (`LS.01`, `LS.06`):**
   - Renders all **61 works (`C001`–`C061`)**, **8 prayer collections**, and **7 versioned bundles** with accent-insensitive search, category filter, author filter, and ownership/availability filter.
   - Preserves exact frozen Stitch DOM IDs (`#catalogue-search`, `#category-filter`, `#author-filter`, `#catalogue-grid`, `#book-detail`, `#edition-provenance`, `#purchase-options`, `#library-search`, `#library-grid`, `#download-manager`, `#book-toc`, `#book-reader-host`, `#reader-tools`, `#notebook-panel`, `#recording-panel`).
   - Distinguishes 4 clear states on every card and detail drawer:
     - **`Free · included`** (e.g., Haydock `C002` + any verified free edition in `included.json`): zero sign-in, instant offline reading.
     - **`Owned`** (permanent non-consumable entitlement verified via signed `OfflineLicense`): Download / Read offline forever; survives expiry of any subscription.
     - **`Available · [localized runtime price]`** (`publication === 'ready'` AND channel offer configured): opens Purchase Sheet showing exact localized price from Play Billing / RC Web Billing (never hardcoded `$2.99`), permanent-vs-recurring terms, edition provenance/rights attribution, sample preview blocks, and *Restore purchases*.
     - **`Coming soon`** (`publication === 'candidate' | 'reviewed'` or no channel offer): Buy control disabled with honest explanation; source/provenance links remain inspectable.
2. **Fail-Closed Security & Offline Ownership Guarantees (`LS.04`, `BS-S4`):**
   - Missing commerce config leaves free liturgy + free included books 100% functional and denies new paid checkout (never unlocks paid editions on missing keys).
   - Never trusts a client-side payment success callback alone: after purchase/restore, client calls `POST /v1/reconcile` → `POST /v1/license` → verifies Ed25519 signature locally with pinned public keys (`kid`) using WebCrypto.
   - Permanent ownership grants have `expiresAt: null` and work indefinitely in airplane mode once downloaded; subscriptions have `min(providerExpiry, issuedAt + 72h)` lease expiry.
   - Network failures never revoke cached licenses; refunds revoke managed access only at the next verified online reconciliation and **never delete personal highlights, notes, bookmarks, or voice memos**.
3. **Immutable Signed Packages & Resumable Download (`LS.03`, `LS.04`, `BS-S4`):**
   - Every edition package is plain UTF-8 `EditionContent` JSON (no executable HTML) with stable block IDs (`book:<editionId>#<blockId>`), signed Ed25519 `PackageManifest`, exact byte length, SHA-256 hash, rights evidence, and `minimumReaderVersion`.
   - Downloads support pause/resume via `Range` + `If-Range: "sha256-..."`, reject tampered/oversized/incompatible packages, and atomically switch active revision in IndexedDB (`*.library.packages.v1`) without losing the previous working revision.
4. **Shared Reading & Personal Study Data (`LS.02`, `LS.05`, `LS.07`):**
   - `LibraryReader` mounts the existing `SectionReader` inside `#book-reader-host` (monolingual English renders cleanly without a fake Latin column; bilingual works render side-by-side).
   - Highlights, CKEditor study notes (`exposure: 'study'`), bookmarks, reading progress, and optional user-initiated local voice memos (`MediaRecorder`, zero auto-recording during Mass) attach via revisioned `ReadingAnchor` (`document_anchor` column added cleanly to `accompaniments`) and remain exportable forever without any paywall.
5. **Recommended v3.0 Launch Catalogue Minimum (Content Readiness Gate):**
   - Code alone does not create sellable books—each purchasable edition requires human-reviewed `RightsEvidence` + `EditionReview` + `ingest-edition.mjs` + `sign:edition`.
   - **Recommended Launch Starter Pack (so v3.0 launches with real working free + paid books without waiting to ingest all 61):**
     - **Free Included (`included.json`):** `C002` Haydock Catholic Bible Commentary (1883 vendored provenance) — proves zero-sign-in free Library reading.
     - **Initial Paid Wave (3–5 flagship public-domain editions, rights-cleared & signed):** e.g., `C003` *Catena Aurea* (St. Thomas Aquinas), `C004` *Confessions* (St. Augustine / Pusey), `C031` *Imitation of Christ* (Thomas à Kempis / Benham), `C021` *Catechism of the Council of Trent* (Donovan), `C059` *Holy Sacrifice of the Mass* (Gihr) — plus 1 bundle (e.g., *Understanding the Mass* or *Doctors & Spiritual Classics* starter) and optional `study_library_all`. All remaining works of the 61 stay visible in the Catalogue as browsable *Coming soon* with provenance links and activate over-the-air on the backend with zero app update needed!

## 3.5 End-to-End Realization Plan (From Current Repo → Live v3.0 Release)

| Wave | Scope & Tasks | Owner | Dependency | Exit Gate / Proof |
|---|---|---|---|---|
| **Wave 0 — Foundation & Play Alignment** | Align all platforms to `mba.robin.helloword`, `app_name = SanctissiMissa`, bump to `3.0.<BUILD>` (`versionCode 300000+`), add `helloword` storage migration fallback, fix `CAL-5` 1960 Sunday commemoration rubric, set `Cargo.toml` `default = []` (Lite no-inference), polish desktop rail `⇤`/`⇥` | Code (Container) | Sign-Off | Unit tests green (`computus`, `forkStorage`, `storageRoot`, `orientation`), `compile_applet` + `lint_applet` clean, Chromium verified |
| **Wave 1 — Bookstore Backend (`BS-S1`–`BS-S5` + Account Deletion)** | Build `services/bookstore/` (Node 24 + `jose` + `node:sqlite`): config/catalog/schema (`BS-S1`), OIDC JWT + durable SQLite repo (`BS-S2`), RevenueCat v2 REST adapter + EntitlementSyncBridge (`BS-S3`), HMAC webhook + Ed25519 manifest/license signer + Range package server + `sign:edition` CLI (`BS-S4`), HTTP server + `DELETE /v1/account` + `activate:check` + systemd unit (`BS-S5`) | Code (Container) | Wave 0 | `npm --prefix services/bookstore run test` 100% green across all 5 suites (hermetic loopback + generated Ed25519/RSA fixtures) |
| **Wave 2 — Client Library Domain, Storage, Ingestion & Installer (`LS.01`–`LS.05`)** | Build `src/core/library/` (`types`, `catalogue`, `store`, `media`, `content`, `download`, `recording`, `versions`, `viewState`), `src/core/entitlements/{api,license}.ts`, `scripts/library/{ingest-edition,validate-editions}.mjs`, `StudyTools` + `RecordingPanel` + `SectionReader` `documentContext` + `accompaniments.document_anchor` migration, initial `included.json` / `editions.json` / `bundles.json` | Code (Container) | Wave 1 wire contracts | `libraryCatalogue`, `libraryStore`, `libraryContent`, `libraryDownloads`, `libraryRecording` test suites 100% green |
| **Wave 3 — Client Identity, Commerce Adapters & Native Android Bridge (`LS.08`–`LS.09`)** | Install `@revenuecat/purchases-js`, `oidc-client-ts`, `@tauri-apps/plugin-{opener,deep-link}`; build `IdentityController` (`mba.robin.helloword://auth/callback`), `PurchaseController`, `EntitlementController`, `PlayPurchaseAdapter`, `src-tauri/src/commerce.rs`, Android `mba/robin/helloword/CommercePlugin.kt` (RC Android SDK `>= 7.11`), compile-time `VITE_COMMERCE_CHANNEL` gate, `content/library/offers.json` schema | Code (Container) | Wave 2 | `libraryEntitlements.test.ts` green (proving Play excludes Web Billing, fail-closed missing keys, reconcile-before-grant); Kotlin compilation verified on build host |
| **Wave 4 — Bookstore / Library / Reader UI & Shell Wiring (`LS.06`, `LS.07`, `LS.10-Bookstore`)** | Adapt frozen Stitch `bookstore.html`, `library.html`, `reader.html` into `BookstoreView`, `LibraryView`, `LibraryReader`, `library.css` (mapped to all 16 theme tokens + 1100px breakpoint); wire `library`, `bookstore`, `book-reader` routes into `App.tsx`, `#/library/<edition>/<block>` deep links, Orientation tour update. *(Decoupled from `CH1–CH6` Chant & Mass Reference so v3.0 ships cleanly.)* | Code (Container) | Wave 3 | `libraryRoutes.test.ts` + full test suite + `compile_applet` + `lint_applet` + live Chromium verification of Catalogue, Purchase Sheet, Free Library, `SectionReader`, Dark/Light themes, 0 console errors |
| **Wave 5 — Operator Provisioning, Content Signing & Play Store Release** | (1) Provision OIDC issuer (`mba.robin.helloword://auth/callback` + API audience); (2) Deploy `services/bookstore/` behind HTTPS + Ed25519 keys + RC HMAC webhook + pass `npm run activate:check`; (3) Link `mba.robin.helloword` Play App in RevenueCat + create Play Console SKUs + populate `content/library/offers.json`; (4) Rights-review, ingest & `sign:edition` launch starter books + mark `ready`; (5) Ingest full `VENDORED/divinum-officium/` → `assets/missal.db`; (6) Build signed AAB (`VITE_COMMERCE_CHANNEL=play`), verify `aapt2`/`apksigner`/16 KB ELF/symbols; (7) Update Play Data Safety + Account Deletion URL + Store Listing; (8) Run physical-device sandbox purchase, restore, offline airplane-mode read, refund reconcile, and `2.37.42002` → `3.0.x` upgrade test; (9) Internal Testing → Pre-Launch Report → Staged Rollout | Operator (Host + Play Console + Device) | Wave 4 | All Part 4 Rubric rows (`GP-*`, `CAL-*`, `MASS-*`, `OFF-*`, `SCRI-*`, `STDY-*`, `UX-*`, `LITE-*`, `BS-*`, `EXP-*`, `PKG-*`, `SEC-*`) = **✅ PASS** → Verdict **`SHIP-READY`** |

---

# Part 4: Exhaustive Final-Build Check-Pass Rubric (`mba.robin.helloword` v3.0)

## 4.1 Verdict & Attestation Doctrine
- **Verdicts (zero waivers):** **`SHIP-READY`** (all applicable rows ✅ PASS with archived evidence from the compiled release binary), **`DEFECTIVE`** (any ❌ FAIL or ⚠️ PARTIAL), or **`INCOMPLETE — pending-operator`** (automated rows ✅, physical device / Play Console rows pending).
- **Evidence Archive (`dist/rubric-runs/v3.0.<BUILD>-<env>-<UTC>/`):**
  - `RUBRIC-RUN.md` (verdict ledger: Row ID → exact evidence file & screencast timecode)
  - `NN-<ID>-<slug>.png` (stills) · `NN-<ID>-<slug>.mp4` (continuous screencasts — Playwright/ffmpeg on web/desktop; `adb screenrecord` on Android) · `logs/<ID>-<tool>.txt` (CLI/test/SQL/ELF/signature logs)
  - **Redaction Rule:** Never capture keystore passwords, API secrets, OIDC tokens, or real payment cards in logs or recordings.

## 4.2 Blocking v3.0 Release Domains (12 Mandatory Domains + 1 Deferred Expansion Domain)

### Domain 1 — Google Play Alignment & Upgrade Safety (`GP-1`–`GP-9`)
| ID | Check | Driver | Pass Criteria | Attestation |
|---|---|---|---|---|
| **GP-1** | Package ID match | AUTO | `aapt2 dump badging` → `package: name='mba.robin.helloword'`, `application-label:'SanctissiMissa'` | `logs/GP-1-aapt2.txt` |
| **GP-2** | Major version & monotonic `versionCode` | AUTO | `3.0.<BUILD>` across all manifests; `versionCode >= 300000` > max Play Console track code | `logs/GP-2-version-audit.txt` + Play Explorer still |
| **GP-3** | Upload key parity | AUTO | `apksigner verify --print-certs` SHA-256 matches Play Console `mba.robin.helloword` upload key | `logs/GP-3-apksigner.txt` |
| **GP-4** | Target SDK & 16 KB ELF alignment | AUTO | `minSdk=24`, `targetSdk=36`; `readelf -l` shows `Align 0x4000` on all `arm64-v8a`/`x86_64` `.so` | `logs/GP-4-elf-16kb.txt` |
| **GP-5** | Native debug symbols zip | AUTO | Unstripped DWARF symbol zip matches AAB Build-IDs for every shipped ABI; uploads cleanly | `logs/GP-5-symbols.txt` + Play still |
| **GP-6** | In-place upgrade (`2.37.42002` → `3.0.x`) | OP | Live Play `2.37.42002` with test notes/highlights/theme upgraded via `adb install -r` / Internal track → zero crash, zero data loss | `NN-GP-6-upgrade.mp4` + before/after stills |
| **GP-7** | AAB size & Play Asset Delivery | AUTO/OP | Base module within Play 200 MB limit (or PAD `corpus_pack` verified offline) | `logs/GP-7-bundletool.txt` |
| **GP-8** | Data Safety, Privacy & Account Deletion | OP | Network capture matches updated Play Data Safety (Purchase history + opaque User ID for Bookstore); in-app + web Account Deletion works | `logs/GP-8-network.txt` + Play Data Safety & deletion stills |
| **GP-9** | Play Pre-Launch Report | OP | Internal testing Pre-Launch Report: 0 crashes, 0 ANRs, 0 security alerts | `NN-GP-9-prelaunch.png` |

### Domain 2 — Corpus Sovereignty & Calendar Accuracy (`CAL-1`–`CAL-6`)
| ID | Check | Driver | Pass Criteria | Attestation |
|---|---|---|---|---|
| **CAL-1** | Production corpus (never bootstrap) | AUTO | `assets/missal.db` from `VENDORED/divinum-officium/` (`files >= 1332`, `sections >= 12769`, 73 Bible books); zero runtime fetches | `logs/CAL-1-corpus-sql.txt` + SHA-256 |
| **CAL-2** | Provenance & attribution | AUTO | All `VENDORED/*/PROVENANCE.md` pinned; About screen shows DO derivative notice & `mba.robin.helloword` | `logs/CAL-2-provenance.txt` + still |
| **CAL-3** | Divinum Officium parity battery | AUTO | Online `scripts/verify-calendar.mjs` 100% pass across 40+ dates | `logs/CAL-3-verify-calendar.txt` |
| **CAL-4** | Resumed Epiphany Sundays (Nov 2026) | AUTO | `2026-11-08`=`PentEpi5-0` (II, green); `11-15`=`PentEpi6-0`; `11-22`=`Pent24-0`; `11-29`=`Adv1-0` (purple) | `logs/CAL-4-nov2026.txt` + still |
| **CAL-5** | 1960 Commemoration rubric (§111) | AUTO | On II-class Sundays (`2026-11-08`), IV-class sanctoral commemorations (`rank <= 1.1`, Four Crowned Martyrs) are omitted; valid II-class commemorations retained | `logs/CAL-5-commem-test.txt` + still |
| **CAL-6** | Full unit test suite green | AUTO | All client + `services/bookstore/` tests exit 0 | `logs/CAL-6-tests.txt` |

### Domain 3 — Holy Mass (`MASS-1`–`MASS-8`)
- `MASS-1` Vertical Subway Map & seasonal routes (Ordinary, Ember, Lent, Pascha, Super Populum) — 4 stills
- `MASS-2` Station click & re-click navigation — screencast
- `MASS-3` Rich lore popovers (never native `<title>`) — screencast
- `MASS-4` Canonical Ordinary ⋈ Propers order + zero raw DO tokens — screencast + still
- `MASS-5` Low vs. Solemn Incensatio & Passiontide/Requiem Judica omission — 3 stills
- `MASS-6` Commune gap-fill provenance badge (`2026-01-21` S. Agnetis) — still
- `MASS-7` Narrow viewport (<1100px) bilingual rubrics & zero horizontal overflow — still
- `MASS-8` Pinned `MapStrip` scroll sync & tap jump — screencast

### Domain 4 — Divine Office (`OFF-1`–`OFF-6`)
- `OFF-1` All 8 canonical hours complete on Sunday & Feria — screencast
- `OFF-2` Psalter schemas & seasonal invitatories match vendored files — log
- `OFF-3` Lent, Easter Octave & First Vespers rubrics — 3 stills
- `OFF-4` All 4 seasonal Marian antiphons at Compline — log + 4 stills
- `OFF-5` 14-day × 8-hour zero-silent-gap sweep — log
- `OFF-6` `OfficeHourMap` part navigation & scroll tracking — screencast

### Domain 5 — Sacred Scripture & Exegesis (`SCRI-1`–`SCRI-3`)
- `SCRI-1` All 73 books bilingual (Vulgate + Douay-Rheims) — log + still
- `SCRI-2` Alternating chapter stack, Scripture strip & `#/verse/...` deep links — screencast
- `SCRI-3` Meaning Panel FTS5 + vector similarity + `SimilarityGlyph` + Ordinary pinning — screencast + still

### Domain 6 — Annotations, Journal, Homily & Sidecar (`STDY-1`–`STDY-6`)
- `STDY-1` Exact-range dual-language highlights surviving restart — screencast
- `STDY-2` `AnnotationIndex` CRUD & jump — screencast
- `STDY-3` Journal capture, CKEditor rich text & Priest/Laity mode — screencast
- `STDY-4` Homily base vs. year-overlay recycling — screencast
- `STDY-5` Calendar indicators & drag-paint theme bars — screencast
- `STDY-6` Sidecar SQLite `.db` snapshot export/import + corrupt file rejection — screencast

### Domain 7 — Orientation, Presentation Tray, Themes, Print & A11y (`UX-1`–`UX-7`)
- `UX-1` 3-option Orientation lifecycle (`Start` / `Dismiss` / `Later`) + Restart from Settings — screencast + still
- `UX-2` Presentation Tray (Mass form, Role lens, Rubrics, Typeface/Size) persistence — screencast
- `UX-3` 8 Theme families × Light/Dark + orthogonal daily liturgical accent — still matrix + token log
- `UX-4` Clean `@media print` bilingual layout — PDF/still
- `UX-5` Back navigation stack (`panel → view → map`), keyboard accessibility, `⇤`/`⇥` rail collapse, 0 console errors — screencast + log
- `UX-6` Responsive mobile (390×844) & tablet (768×1024) zero overflow, ≥44px tap targets — 2 stills
- `UX-7` About media montage & 2× zoom/pan lightbox — screencast

### Domain 8 — Lite Edition No-Inference Hygiene (`LITE-1`–`LITE-3`)
- `LITE-1` Zero Companion UI, intercom badge, Companion tour step, or Settings › Companion models — DOM snapshot + 3 stills
- `LITE-2` Zero startup WebGPU probing, model catalog fetches, or `inference_*` IPC calls — console/network log
- `LITE-3` Lite web/Android/desktop artifacts exclude `@mlc-ai/web-llm` and `llama-cpp-2` (`default = []`) — bundle manifest log

### Domain 9 — Functional Bookstore, Library & Commerce (**Mandatory v3.0 Blocking Gates** `BS-1`–`BS-7`)
| ID | Check | Driver | Pass Criteria | Attestation |
|---|---|---|---|---|
| **BS-1** | Catalogue, Filters & Honest States | AUTO | All 61 works, 8 collections, 7 bundles browse/filter cleanly with frozen DOM IDs; Haydock marked *Free · included*; candidates disable Buy with honest reason; ready editions show localized runtime price (zero hardcoded prices) | Screencast `NN-BS-1-catalogue.mp4` + still |
| **BS-2** | Play Billing Channel Isolation | AUTO | Play AAB (`VITE_COMMERCE_CHANNEL=play`) contains ZERO `@revenuecat/purchases-js` / Web Billing / Stripe URLs; checkout routes exclusively via `CommercePlugin.kt` → RC Android SDK `>= 7.11` | `logs/BS-2-channel-audit.txt` |
| **BS-3** | Backend Service & Merchant Activation | AUTO/OP | `services/bookstore/` tests 100% green; live HTTPS deployment passes `npm run activate:check` (OIDC JWKS + RC v2 project + Ed25519 keys + SQLite + package root) | `logs/BS-3-activate-check.txt` |
| **BS-4** | E2E OIDC Sign-In, Purchase, Restore & Refund | OP | On physical Android (`mba.robin.helloword://auth/callback`) & Web: sign in → sandbox buy non-consumable edition → `POST /v1/reconcile` + signed `OfflineLicense` → reinstall/second device *Restore purchases* → sandbox refund revokes future managed download while preserving user notes; forged webhook rejected 401 | Screencast `NN-BS-4-commerce-e2e.mp4` + redacted logs |
| **BS-5** | Signed Package Download, Resume & Offline Read | AUTO/OP | Ed25519 manifest verified; Range 206 resume succeeds; tampered bytes/signature rejected without corrupting prior revision; downloaded owned book opens offline in airplane mode via shared `SectionReader` | Screencast `NN-BS-5-download-offline.mp4` + log |
| **BS-6** | Shared Book Study Tools & Voice Notes | AUTO/OP | Highlights, sidecar notes (`document_anchor`), bookmarks, progress, and explicit-gesture local audio memos persist across restart, survive book removal/expiry, and export ungated; mic released on route exit | Screencast `NN-BS-6-reader-study.mp4` |
| **BS-7** | In-App & Web Account Deletion | OP | Authenticated user deletes Bookstore account mapping cleanly; local on-device notes/highlights remain intact; public deletion URL verified | Screencast `NN-BS-7-account-delete.mp4` |

### Domain 10 — Export, Share Plaque & PWA (`EXP-1`–`EXP-3`)
- `EXP-1` HTML / Markdown / JSON export non-empty and valid — log
- `EXP-2` `#/s/<payload>` Share plaque & `#/library/<edition>/<block>` deep links + malformed fallback — screencast
- `EXP-3` PWA offline launch & safe self-applying update (deferred when editor dirty) — screencast

### Domain 11 — Multi-Platform Packaging & Parity (`PKG-1`–`PKG-5`)
- `PKG-1` Single frozen `3.0.<BUILD>` / `mba.robin.helloword` identity across all hosts — identity matrix log
- `PKG-2` Web = Linux = Windows = Android liturgical content parity (`2026-07-05` & `2026-11-08`) — parity diff + stills
- `PKG-3` Linux `.deb` & `.AppImage` install-run — screencast + SHA-256
- `PKG-4` Windows EXE/MSI/MSIX install-run — screencast + SHA-256
- `PKG-5` Android physical-device full end-to-end pass — `adb screenrecord`

### Domain 12 — Security, Secrets & Store Compliance (`SEC-1`–`SEC-3`)
- `SEC-1` Zero secrets/keys (`rcb_`, `sk_`, keystore passwords, Ed25519 private key) in repo/bundles/APK — scan log
- `SEC-2` CSP blocks inline scripts; Android release `usesCleartextTraffic="false"` — manifest audit log
- `SEC-3` Plain-text EditionContent (zero HTML execution), safe URL validation — XSS audit log

### Deferred Post-v3.0 Expansion Gates (`POST-*`, N/A for v3.0 unless explicitly pulled into scope)
- `POST-1` Catena Aurea Audiobook Player + ~250 MB Metered-Data Voice Gate
- `POST-2` Gregorian Chant Workspace (`CH1–CH6`, 4 states + printable Schola PDF)
- `POST-3` Mass Reference Guide (`CH5–CH6`, 37 liturgically reviewed articles + 1962/Ordinary toggle)

---

## 4.3 Release Sign-Off Attestation Block

```text
RELEASE ATTESTATION — mba.robin.helloword (SanctissiMissa)
Build Version: v3.0.XXXXX (versionCode: 30000X) · Commit: <git-sha>
Edition: Lite (No-Inference) + Functional Bookstore · Channels: [Google Play | Web | Linux | Windows]
Corpus SHA-256: <sha256 of assets/missal.db>
Bookstore Service Release: <git-sha / systemd active UTC>
Launch Ready Editions: <comma-separated editionId@revision list>
Evidence Archive: dist/rubric-runs/v3.0.XXXXX-<env>-<UTC>/

Verdict: [SHIP-READY | DEFECTIVE | INCOMPLETE — pending-operator]
Pending/Failed Row IDs: <none | comma-separated list>

Attestation: I confirm every PASS row above was verified by direct observation
of the cited evidence artifact built from the signed release binary, all
interactive journeys are backed by archived screencasts, no Play Store
identity/signing/upgrade/Data Safety/Payments/Account-Deletion requirement was
waived, and no credentials or private user data appear in archived evidence.
```
