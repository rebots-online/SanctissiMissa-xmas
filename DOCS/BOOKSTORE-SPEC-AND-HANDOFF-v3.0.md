# SanctissiMissa v3.0 — Bookstore Architecture Specification, Design Rationale & Engineering Kickoff Prompts

**Date:** 2026-12-07  
**App Identity:** `SanctissiMissa` · `mba.robin.helloword` · `v3.0.45330` (`versionCode: 300000`)  
**Authority:** Conforms to `DOCS/MINUTES-AND-DECISIONS-v3.0-2026-12-06.md` (`D-v3-01` through `D-v3-11`), `DOCS/ARCHITECTURE/bookstore-service-20260913.md`, `DOCS/ARCHITECTURE/library-study-20260913.md`, and `DOCS/STORAGE-NAMESPACE.md` (Decision 22).

---

## 1. Current Implementation Inventory (Done vs. Remaining Accessory Integrations)

Before any agent writes a single line of code, it must respect what is **already implemented and tested** so nothing is duplicated or broken.

### 1.1 Already Implemented & Verified (79/79 Unit Tests Passing)

| Layer | Location | Verified Capabilities |
|---|---|---|
| **Standalone Bookstore Backend** | `services/bookstore/src/` (18 TS files, 6 test suites — 11/11 pass) | Zero-dependency Node 22+/24 TypeScript HTTP server using `node:sqlite` WAL ledger, `GET /healthz`, `GET /v1/catalogue`, `POST /v1/play/verify` (`D-v3-08`), `GET /v1/entitlements`, `POST /v1/entitlements/sync`, `GET /v1/editions/:id/manifest`, `GET /v1/editions/:id/content` (HTTP `206` Range), timing-safe `POST /v1/webhooks/revenuecat`, Ed25519 manifest & `OfflineLicense` signing, `publish.ts` & `activate.ts` CLIs, `systemd` service unit. |
| **Client Library Domain & Storage** | `src/core/library/` (`catalogue`, `content`, `download`, `media`, `recording`, `store`, `types`, `versions`, `viewState`) | 61-work catalogue seed validator, 4-state honest UI resolver (`libraryActionState`), `LibraryStore` (sidecar-backed), `LibraryMediaStore` (IndexedDB editions + voice memo blobs), `EditionInstaller` (Ed25519 WebCrypto verification, HTTP 206 chunked resume, SHA-256 atomic commit, uninstall preserving bookmarks/notes/memos), `RecordingController`. |
| **Client Entitlements & Channel Gate** | `src/core/entitlements/` (`api`, `index`, `license`, `play`, `purchases`) | Strict `VITE_COMMERCE_CHANNEL` (`play` vs. `web`) isolation, fail-closed WebCrypto Ed25519 `OfflineLicense` verifier, `BookstoreApi` client (`verifyAnonymousPlay`, `syncEntitlements`, `createEditionFetcher`), `EntitlementController` with reconcile-before-grant. |
| **Client UI Views** | `src/ui/library/` (`BookstoreView`, `LibraryView`, `LibraryReader`, `StudyTools`, `RecordingPanel`, `library.css`) | Frozen Stitch DOM IDs (`#catalogue-search`, `#category-filter`, `#author-filter`, `#catalogue-grid`, `#book-detail`, `#edition-provenance`, `#purchase-options`, `#library-search`, `#library-grid`, `#download-manager`, `#book-toc`, `#book-reader-host`, `#reader-tools`, `#notebook-panel`, `#recording-panel`), shared `SectionReader` with Kokoro-82M English TTS + glowing karaoke word highlight, offline Haydock (`C002`) install & read flow. |
| **Native Scaffolding** | `src-tauri/src/commerce.rs`, `src-tauri/gen/android/.../CommercePlugin.kt`, `build.gradle.kts` | RevenueCat Android SDK `8.11.0` declared in Gradle, `CommercePlugin.kt` skeleton for `configure`, `getOffers`, `purchase`, `restore`, Tauri command names registered in `src-tauri/src/lib.rs`. |
| **Catalogue & Launch Metadata** | `content/library/{catalogue.seed,commerce.seed,editions,bundles,offers,included}.json` + `scripts/library/{ingest-edition,validate-editions}.mjs` | 61 catalogue works (`price: null`), `C002` Haydock bundled & SHA-256 verified offline, 4 flagship launch descriptors (`C004` *Confessions*, `C031` *Imitation of Christ*, `C032` *Introduction to the Devout Life*, `C052` *True Devotion to the Blessed Virgin*) aligned to `commerce.seed.json`. |

### 1.2 Remaining Accessory Integrations Needed for Turnkey Production Launch

| ID | Gap / Accessory Integration | Why It Is Required Before Production Launch |
|---|---|---|
| **ACC-1** | **Client Remote Download & Live Catalogue Sync (`BookstoreView`, `LibraryView`, `BookstoreApi`)** | `BookstoreView.tsx` currently installs bundled Haydock (`installIncluded`) but displays a notice for owned remote editions instead of invoking `installer.installRemote(editionId, api.createEditionFetcher(token), onProgress)` with live progress bar, cancel/retry, and startup/on-demand `GET /v1/catalogue` merge so newly published books activate server-side with **zero app update**. |
| **ACC-2** | **Backend Production Hardening (`services/bookstore/src/server.ts` + ops)** | Missing: (a) CORS allowlist (`ALLOWED_ORIGINS`) & `OPTIONS` preflight for web/Tauri origins, (b) per-IP + per-customer rate limiting on `POST /v1/play/verify` & `POST /v1/entitlements/sync` to protect RevenueCat v2 quotas, (c) security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security`), structured JSON audit logs (zero secret/token leakage), graceful `SIGTERM`/`SIGINT` drain, and SQLite WAL hot-backup script. |
| **ACC-3** | **Keygen, Key-Rotation & Self-Hosted Deployment Kit (`services/bookstore/`)** | Missing: `keygen.ts` CLI to mint Ed25519 edition & license keypairs and emit ready-to-paste `VITE_BOOKSTORE_PUBLIC_KEYS_JSON` + `.env` snippets; multi-key public-key ring support (`EDITION_SIGNING_EXTRA_PUBLIC_KEYS_JSON` / `LICENSE_SIGNING_EXTRA_PUBLIC_KEYS_JSON`) for zero-downtime key rotation; `Dockerfile`, `docker-compose.yml`, and Caddy reverse-proxy config for zero-cost/low-cost VPS hosting. |
| **ACC-4** | **Full-Text Public-Domain Book Ingestion & Signing for Launch Pack (`C004`, `C031`, `C032`, `C052`)** | `content/library/editions.json` currently has `sha256: null` and `byteLength: null` for the 4 flagship paid editions. Needs deterministic public-domain text ingestion pipeline (`scripts/library/build-launch-packages.mjs`) transforming curated public-domain texts into schema-v1 `EditionContent` JSON packages, generating SHA-256 + byte lengths, signing manifests into `services/bookstore/data/packages/` + `catalog.json`, and validating zero copyright/rights violations. |
| **ACC-5** | **Tauri 2 Android Native Plugin Bridge (`src-tauri/src/commerce.rs` ↔ `CommercePlugin.kt` ↔ `MainActivity.kt`)** | Currently `commerce.rs` returns an unbridged fallback error and `MainActivity.kt` does not register `CommercePlugin`. Must wire Tauri 2's mobile plugin bridge (`tauri::plugin::PluginHandle` on `#[cfg(target_os = "android")]`) so `commerce_configure`, `commerce_offers`, `commerce_purchase`, and `commerce_restore` invoke live RevenueCat Android SDK `8.11.0` methods, while keeping non-Android builds compiling cleanly without JNI symbols. |
| **ACC-6** | **Store Provisioning & Sync Tooling (Google Play Console + RevenueCat v2)** | Manually creating 60+ IAP products, bundles, and `reference_<editionId>` entitlements in Google Play Console and RevenueCat is error-prone. Needs an idempotent CLI (`services/bookstore/scripts/sync-store-catalog.mjs`) that reads `content/library/commerce.seed.json` + `editions.json` + `bundles.json` and (a) emits a Google Play Console CSV import file and (b) supports `--dry-run` / `--apply` sync against RevenueCat v2 REST APIs with full-cost-plus pricing guardrails (no hardcoded prices in the client!). |
| **ACC-7** | **Isolated Web Billing Channel (`VITE_COMMERCE_CHANNEL=web`)** | Desktop/Web non-Play builds need an explicit `WebBillingAdapter` (strictly dead-code-eliminated when `VITE_COMMERCE_CHANNEL=play` so zero Web Billing/Stripe code enters the Play AAB) plus clean OIDC/restore UX for non-Play channels. |
| **ACC-8** | **End-to-End Integration Test Harness (Client ↔ Bookstore Server ↔ Mock RevenueCat v2)** | Needs an automated integration test (`tests/bookstoreE2E.test.ts`) that boots `createBookstoreServer` + an in-process mock RevenueCat v2 server, executes `EntitlementController.reconcileAnonymousPlay` → `BookstoreApi.createEditionFetcher` → `EditionInstaller.installRemote` (verifying HTTP 206 multi-chunk resume, Ed25519 manifest check, SHA-256 check, and tamper rejection) → persists to `LibraryStore` + `LibraryMediaStore`. |

---

## 2. Architecture & Design-Factor Rationale

Every design factor below is normative. Any agent implementing or extending the Bookstore must preserve these invariants.

### 2.1 Zero-Sign-In Anonymous Play Billing (`D-v3-08`)
- **Design:** Android Google Play builds (`VITE_COMMERCE_CHANNEL=play`) require **zero account creation or login**. RevenueCat Android SDK (`8.11.0`) initializes anonymously (`$RCAnonymousID:...`), executes native Google Play Billing, and restores purchases across Android devices tied to the user's Google Play account. After purchase or restore, the client sends `rcAppUserId` to `POST /v1/play/verify`; the Bookstore server independently queries RevenueCat v2 (`GET /v2/projects/{project_id}/customers/{id}/active_entitlements`), verifies ownership, persists the reconciled ledger snapshot, and returns (a) an Ed25519-signed `OfflineLicense` and (b) a short-lived EdDSA-signed download bearer token scoped solely to that `rcAppUserId`.
- **Rationale:** Preserves SanctissiMissa's *"No sign-in required"* Play Store positioning, eliminates Google Play's mandatory in-app + web Account Deletion Policy surface, minimizes Play Data Safety disclosures (*Purchase history* only — no email/profile PII), and removes any external OIDC/Firebase Auth blocker from v3.0 launch.
- **Rejected Alternatives:** Mandatory email/OIDC login (conversion killer + Play Account Deletion obligation); trusting client-claimed entitlements without server verification (trivially spoofable via APK patching).
- **Invariant:** The server **never** trusts a client-asserted entitlement list; every license and paid download token is minted strictly from server-side RevenueCat v2 verification (or verified RevenueCat webhooks).

### 2.2 Compile-Time Store Channel Isolation (`play` vs. `web`)
- **Design:** `VITE_COMMERCE_CHANNEL` is evaluated at build time (`play` for Google Play AABs; `web` for Web/Desktop direct builds). In `play` builds, all Web Billing / Stripe / external checkout code paths are unreachable and tree-shaken out.
- **Rationale:** Google Play Payments Policy strictly prohibits shipping alternative digital-goods payment flows or external purchase links inside Play-distributed Android binaries.
- **Invariant:** A `play` bundle must contain zero Stripe URLs, zero Web Billing SDK imports, and zero "buy on web" links.

### 2.3 Dual-Key Ed25519 Cryptography & Fail-Closed Client Verification
- **Design:** Two distinct Ed25519 keypairs exist:
  1. **Edition Signing Key (`EDITION_SIGNING_PRIVATE_KEY_PEM`)** signs canonical-JSON `EditionManifestPayload` objects (`editionId`, `version`, `sha256`, `byteLength`, `access`, `entitlementKey`, `keyId`, `signedAt`).
  2. **License Signing Key (`LICENSE_SIGNING_PRIVATE_KEY_PEM`)** signs `OfflineLicensePayload` objects (`subject`, `channel`, `entitlements`, `permanentEntitlements`, `issuedAt`, `expiresAt`, `keyId`) and short-lived download session tokens.
  Public SPKI keys are embedded in the client via `VITE_BOOKSTORE_PUBLIC_KEYS_JSON` (keyed by `keyId` for rotation). Client verification uses WebCrypto `Ed25519` over deterministic sorted-key `canonicalJson()`.
- **Rationale:** Separating edition integrity from customer licensing allows rotating the online license key frequently (or keeping the edition signing key offline/CI-only) without re-signing the entire book library. Fail-closed verification ensures tampering with localStorage, MITM package substitution, or expired subscription caches never unlock unauthorized content.
- **Invariant:** If `VITE_BOOKSTORE_PUBLIC_KEYS_JSON` is empty or the `keyId` is unknown, client signature verification **must** return `false` (fail closed).

### 2.4 Permanent vs. Subscription Entitlement Preservation
- **Design:** The SQLite WAL ledger (`services/bookstore/src/schema.sql`) tracks `entitlements` (current active set) separately from `permanent_entitlements` (lifetime one-time purchases: `reference_*` and `bundle_*`). When `study_library_all` (future subscription) expires, permanent book purchases remain intact forever. Webhook events are deduplicated idempotently by `event_id` in `webhook_events`.
- **Rationale:** Users who buy a permanent book edition expect lifetime ownership regardless of whether they later cancel an optional all-access subscription.
- **Invariant:** Expiration of `study_library_all` must never strip any `reference_*` or `bundle_*` entitlement.

### 2.5 Permanently Free Haydock (`C002`)
- **Design:** `C002` (*Haydock Catholic Bible Commentary*, `haydock-commentary-en`) has `access: 'free'`, `entitlementKey: null`, `productId: null`, is bundled offline in `content/library/included.json`, and is enforced free in both `catalogue.ts` (`canPublishEdition`), `viewState.ts` (`libraryActionState`), `publish.ts`, and `access.ts`.
- **Rationale:** Delivers immediate Day-1 offline study value (proving the Library Reader, Kokoro-82M karaoke TTS, bookmarks, and voice memos without requiring a purchase) and honors the permanent editorial commitment in `bookstore-service-20260913.md §2`.
- **Invariant:** `C002` must never be attached to any paid SKU, bundle charge, or paywall.

### 2.6 Zero Hardcoded Prices & Honest 4-State UI
- **Design:** `catalogue.seed.json` enforces `price: null` on every work. Live localized prices (`$4.99`, `€4,99`, etc.) come **exclusively** from the store runtime (`RevenueCat` → Google Play Billing / Web Billing). Every work resolves through `libraryActionState()` into exactly one of 4 honest states:
  1. `Free · included` (bundled/free rights-reviewed edition)
  2. `Owned` (verified active entitlement)
  3. `Buy · <runtime price>` (rights-reviewed paid edition + live store offer present)
  4. `Coming soon` (unreviewed candidate OR store offer not yet live on this channel)
- **Rationale:** Prevents stale/wrong currency strings, avoids Apple/Google store rejection for misleading pricing, and lets all 61 curated Catholic classics remain discoverable while launching cleanly with Haydock + 4 flagship paid books.

### 2.7 Zero-App-Update Server-Driven Catalogue Activation
- **Design:** The client ships with `content/library/catalogue.seed.json` (61 works) + launch `editions.json`, and refreshes live `editions`, `bundles`, and `offers` from `GET /v1/catalogue` when online, merging any newly rights-reviewed & published editions dynamically.
- **Rationale:** Adding book #6 through book #61 requires only running the ingestion + Ed25519 signing CLI on the Bookstore server and creating the Play/RevenueCat SKU — **no new Android AAB or store review needed**.

### 2.8 Resumable Integrity-Checked Downloads & Study Data Preservation
- **Design:** `GET /v1/editions/:id/content` supports `Accept-Ranges: bytes`, `ETag`, and `206 Partial Content`. `EditionInstaller.installRemote()` downloads chunks (`64 KB` default), verifies `SHA-256` against the Ed25519-signed manifest, parses and validates `EditionContent` schema v1, and commits atomically into IndexedDB (`LibraryMediaStore`) + `LibraryStore`. Uninstalling an edition deletes only the text payload; all bookmarks, highlights, margin notes, and local voice memos survive intact and re-attach automatically upon re-download.
- **Rationale:** Catholic classics (e.g., *Catena Aurea*, *Summa Theologiae*) can be multi-megabyte texts; mobile connections drop, and users must never lose years of study notes when clearing device storage.

### 2.9 Storage Boundary (`Decision 22`: Shared `mba.robin` vs. Private Paid Content)
- **Design:** Public, sharable heavy assets (Kokoro-82M ONNX voice weights now; `.zim` archives and local LLM weights in future releases) live in the shared `mba.robin` asset plane (`src/core/storage/sharedAssets.ts`). Private user data (SQLite sidecar, bookmarks, voice memos, `OfflineLicense`s, and paid book packages) remain strictly app-private.
- **Rationale:** Avoids forcing users to redownload 250 MB–4 GB shared models across multiple `mba.robin.*` apps while protecting paid book packages and personal notes from cross-app exposure and maintaining Play Scoped Storage compliance (no `MANAGE_EXTERNAL_STORAGE`).

### 2.10 Zero-Subsidy Economics & Future OpenRouter Policy (`D-v3-11`)
- **Design:** Zero-dependency Node 22/24 + SQLite WAL architecture keeps Bookstore server hosting near-zero cost (~$4–$6/month single VPS or container, no managed Postgres/Redis needed). No OpenRouter or LLM keys exist in v3.0 Lite. For any future hosted AI release: (a) server-side OpenRouter Admin/Provisioning API mints per-user spending-capped keys directly for the app, and (b) every paid tier is priced **full-cost-plus** (store fee 15–30% + RevenueCat fee + infra + OpenRouter token cap + margin) so the operator **never** subsidizes API usage out of pocket.

---

## 3. Exact Contracts & File Map

### 3.1 HTTP API Surface (`services/bookstore`)

| Method & Path | Auth | Behavior |
|---|---|---|
| `GET /healthz` | Public | Health + capability flags (`anonymousPlayEnabled`, `oidcEnabled`). |
| `GET /v1/catalogue` | Public | Live `editions[]`, `bundles[]`, `offers[]`, and `publicKeys` (SPKI base64) for zero-app-update activation. |
| `POST /v1/play/verify` | Anonymous Play (`{ rcAppUserId }`) | Queries RevenueCat v2 server-side, updates SQLite ledger, returns `{ subject, channel, entitlements, permanentEntitlements, syncedAt, offlineLicense, downloadToken }`. Rate-limited. |
| `GET /v1/entitlements` | Bearer (Play session token OR OIDC JWT) | Returns cached reconciled snapshot + fresh Ed25519 `OfflineLicense`. |
| `POST /v1/entitlements/sync` | Bearer (Play session token OR OIDC JWT) | Forces RevenueCat v2 re-sync, returns updated snapshot + fresh Ed25519 `OfflineLicense`. Rate-limited. |
| `GET /v1/editions/:id/manifest` | Public for `free`; Bearer + active entitlement for `paid` | Returns Ed25519-signed `SignedEditionManifest`. |
| `GET /v1/editions/:id/content` | Public for `free`; Bearer + active entitlement for `paid` | Serves verified package bytes with `Accept-Ranges: bytes`, `ETag`, and `200`/`206 Partial Content`. |
| `POST /v1/webhooks/revenuecat` | Timing-safe `Authorization` header | Deduplicates `event.id`, reconciles customer via RevenueCat v2, preserves permanent entitlements. |

### 3.2 Environment Variables

**Client (`.env.example` — zero secrets, public keys only):**
- `VITE_COMMERCE_CHANNEL` (`play` | `web`)
- `VITE_REVENUECAT_ANDROID_API_KEY` (public RevenueCat Android SDK key — Play builds)
- `VITE_REVENUECAT_WEB_API_KEY` (public RevenueCat Web Billing key — Web builds only, omitted in Play)
- `VITE_BOOKSTORE_API_URL` (canonical `https://hg5iggi7gw6k.sanctissimissa.com`; source: `~/Admin-Manual/CREDENTIALS/SanctissiMissa/client-build.env`, project §L.22; public activation pending)
- `VITE_BOOKSTORE_PUBLIC_KEYS_JSON` (JSON map `{ "<keyId>": "<spkiBase64>" }` for Ed25519 verification)
- `VITE_KOKORO_MODEL_BASE_URL`, `VITE_APP_NAME=SanctissiMissa`, `VITE_APP_NAMESPACE=mba.robin.helloword`, `VITE_STORAGE_SCOPE=common`

**Server (`services/bookstore/.env.example` — strictly server-side, never committed):**
- `PORT`, `HOST`, `DB_PATH`, `CATALOG_PATH`, `CONTENT_ROOT`
- `ALLOW_ANONYMOUS_PLAY=true`, `ALLOWED_ORIGINS`
- `REVENUECAT_V2_PROJECT_ID`, `REVENUECAT_V2_SECRET_KEY`, `REVENUECAT_WEBHOOK_AUTH`
- `EDITION_SIGNING_KEY_ID`, `EDITION_SIGNING_PRIVATE_KEY_PEM`, `EDITION_SIGNING_EXTRA_PUBLIC_KEYS_JSON`
- `LICENSE_SIGNING_KEY_ID`, `LICENSE_SIGNING_PRIVATE_KEY_PEM`, `LICENSE_SIGNING_EXTRA_PUBLIC_KEYS_JSON`, `LICENSE_TTL_DAYS=30`
- Optional (for non-Play OIDC): `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL`

### 3.3 Hosting & Infrastructure Topology (`D-v3-12` — Zero-Subsidy Ops)

Because `services/bookstore` uses **zero runtime npm dependencies** and embeds **SQLite WAL (`node:sqlite`)** on local disk (no external Postgres/Redis server to pay for or administer), it runs comfortably inside $0–$5/month infrastructure:

| Tier | Host Option | Recommended Role | Notes & Guardrails |
|---|---|---|---|
| **Primary (Recommended)** | **Oracle Cloud Always Free** (Ampere A1 ARM64 VM — up to 4 OCPU / 24 GB RAM / 200 GB volume / 10 TB egress, or AMD Micro) | Live Bookstore API (`services/bookstore`), RevenueCat webhook receiver, SQLite WAL ledger, Caddy automatic HTTPS | **Cost: $0/mo.** Runs natively on Ubuntu 24.04 ARM64 (`aarch64`) or x86_64 via `systemd` or Docker + Caddy. Configure nightly encrypted `backup-sqlite.mjs` snapshots to Oracle Object Storage Free Tier (20 GB) or Homelab (`rsync`/Restic) to protect against Oracle Free Tier idle-reclamation (keep a tiny health/backup cron active or upgrade account to Pay-As-You-Go with $0 always-free usage so Oracle never reclaims idle instances). |
| **Static Asset Mirror (Zero Cost)** | **Lifetime Prepaid Shared Hosting** (10-year reliable host) | Static HTTPS host for public Kokoro-82M `.onnx` weights (`VITE_KOKORO_MODEL_BASE_URL`), `SanctissiMissa` web PWA mirror, and public checksums | Shared hosting excels at static files with zero maintenance; avoid running the live Bookstore API on shared hosting unless it explicitly provides persistent Node 22+ daemons + local writable SQLite + incoming HTTPS webhooks. |
| **Portable VPS Fallbacks** | **Vultr / Hostinger VPS** | Drop-in 1-command migration target if Oracle is ever unavailable | Exact same `systemd` unit or `Dockerfile` + `Caddyfile` + SQLite snapshot restore; switch DNS A/AAAA record with <5 min downtime. |
| **Homelab** | **Homelab (Docker / systemd)** | Offsite SQLite backup target + zero-cost warm standby via **Cloudflare Tunnel** (`cloudflared`) | Never expose home residential IP directly; Cloudflare Tunnel gives automatic HTTPS + DDoS shielding for RevenueCat webhooks if ever failed over to homelab. |

---

## 4. Ready-to-Use Kickoff Prompts

### Prompt A — External Coding Agent Kickoff (Claude Code / OpenAI Codex / GLM-5.3 / GLM-5.4)

Copy and paste the block below directly into Claude Code, Codex, or GLM-5.3/5.4 opened at the root of this repository:

```text
You are completing the production accessory integrations (ACC-1 through ACC-8) for the SanctissiMissa v3.0 Bookstore (`mba.robin.helloword`).

FIRST, READ THESE AUTHORITATIVE FILES (do not guess or rewrite existing passing code):
1. `DOCS/BOOKSTORE-SPEC-AND-HANDOFF-v3.0.md` (complete spec, rationale, and ACC-1..ACC-8 task definitions)
2. `DOCS/MINUTES-AND-DECISIONS-v3.0-2026-12-06.md` (locked operator decisions D-v3-01..D-v3-11)
3. `services/bookstore/src/server.ts`, `config.ts`, `publish.ts`, `activate.ts`
4. `src/core/entitlements/{api,index,purchases,play,license}.ts`
5. `src/core/library/{download,catalogue,viewState,store,media}.ts`
6. `src/ui/library/{BookstoreView,LibraryView,LibraryReader}.tsx`
7. `src-tauri/src/commerce.rs`, `src-tauri/src/lib.rs`, and `src-tauri/gen/android/app/src/main/java/mba/robin/helloword/{MainActivity,CommercePlugin}.kt`

HARD INVARIANTS (NEVER VIOLATE):
- Zero OpenRouter or LLM keys anywhere in v3.0 Lite (D-v3-11).
- Zero sign-in required on Android Google Play (`VITE_COMMERCE_CHANNEL=play`, D-v3-08).
- Zero Web Billing / Stripe code or links inside Play builds (`play` vs `web` compile-time gate).
- Zero hardcoded prices anywhere in client JSON or UI; live prices come strictly from store runtime; otherwise show `Coming soon`.
- Haydock (`C002`, `haydock-commentary-en`) is permanently free offline (`access: 'free'`, `entitlementKey: null`, `productId: null`).
- Never trust client-claimed entitlements; server verifies against RevenueCat v2 before minting Ed25519 `OfflineLicense`s or download tokens.
- Keep `services/bookstore/` zero-runtime-dependency Node 22+/24 TypeScript (`node:sqlite`, `node:crypto`, `node:http`).
- Use `origin master` (never `main`).

EXECUTE ACC-1 THROUGH ACC-8 IN ORDER:
1. ACC-1 (Client Remote Download & Live Catalogue Merge):
   - Add `fetchCatalogue()` to `src/core/entitlements/api.ts` and wire `BookstoreView.tsx` + `LibraryView.tsx` to merge live server editions/bundles/offers when `VITE_BOOKSTORE_API_URL` is configured (falling back cleanly to bundled JSON when offline/unconfigured).
   - Wire `BookstoreView.tsx` & `LibraryView.tsx` owned-paid download buttons to `installer.installRemote(editionId, entController.api.createEditionFetcher(entitlements.downloadToken), onProgress)` with live percentage progress, cancel/retry, and automatic open in `LibraryReader`.
2. ACC-2 (Bookstore Server Production Hardening):
   - Add `ALLOWED_ORIGINS` CORS + `OPTIONS` preflight handling, security response headers, structured JSON audit logging (masking all tokens/keys), graceful `SIGTERM`/`SIGINT` shutdown, and an in-memory sliding-window rate limiter on `POST /v1/play/verify` and `POST /v1/entitlements/sync`.
   - Add `services/bookstore/scripts/backup-sqlite.mjs` for safe online SQLite WAL backups.
3. ACC-3 (Keygen, Rotation & Multi-Arch Oracle Free Tier / VPS / Homelab Deployment Kit):
   - Add `services/bookstore/src/keygen.ts` CLI (generates Ed25519 edition + license keypairs and prints `.env` + `VITE_BOOKSTORE_PUBLIC_KEYS_JSON` output).
   - Add multi-key public-key ring support in `config.ts` & `GET /v1/catalogue` for zero-downtime key rotation.
   - Add multi-arch (`linux/arm64` for Oracle Cloud Ampere A1 Free Tier + `linux/amd64` for Vultr/Hostinger/homelab) `services/bookstore/Dockerfile`, `docker-compose.yml`, `Caddyfile.example`, `deploy/oracle-ubuntu-setup.sh`, and `deploy/README.md` covering Oracle Cloud Always Free (primary), lifetime shared hosting (Kokoro-82M static weights mirror), Vultr/Hostinger, and homelab + Cloudflare Tunnel failover.
4. ACC-4 (Launch Flagship Public-Domain Packages — C004, C031, C032, C052):
   - Build `scripts/library/build-launch-packages.mjs` to ingest vetted public-domain English texts for `confessions-en`, `imitation-of-christ-en`, `introduction-to-the-devout-life-en`, and `true-devotion-to-the-blessed-virgin-en` into schema-v1 `EditionContent` JSON packages, compute real SHA-256 + byte lengths, update `content/library/editions.json` + `services/bookstore/data/catalog.json`, and pass `node scripts/library/validate-editions.mjs`.
5. ACC-5 (Tauri 2 Android Native Plugin Bridge):
   - Wire `src-tauri/src/commerce.rs` to invoke `CommercePlugin.kt` on `#[cfg(target_os = "android")]` via Tauri 2's mobile plugin API (`PluginHandle`), register `CommercePlugin` in `MainActivity.kt`, and keep desktop/Linux builds compiling cleanly without Android-only symbols.
6. ACC-6 (Google Play & RevenueCat v2 Provisioning CLI):
   - Build `services/bookstore/scripts/sync-store-catalog.mjs` reading `content/library/commerce.seed.json`, `editions.json`, and `bundles.json` to (a) generate a Google Play Console bulk-import CSV and (b) sync products/entitlements to RevenueCat v2 (`--dry-run` default, `--apply` explicit), with a full-cost-plus pricing worksheet helper.
7. ACC-7 (Isolated Web Billing Channel):
   - Implement clean `web` channel checkout/restore wiring in `src/core/entitlements/purchases.ts` strictly gated behind `VITE_COMMERCE_CHANNEL === 'web'` so Vite tree-shakes it completely out of Play builds.
8. ACC-8 (End-to-End Integration Test Suite):
   - Create `tests/bookstoreE2E.test.ts` spinning up real `createBookstoreServer` + in-process mock RevenueCat v2 HTTP server, testing the entire flow: `reconcileAnonymousPlay` → Ed25519 `OfflineLicense` verification → chunked HTTP `206` `EditionInstaller.installRemote` → `LibraryStore`/`LibraryMediaStore` persistence → tamper rejection → uninstall preserving bookmarks & voice memos.

VERIFICATION GATE (MUST ALL PASS BEFORE FINISHING):
- `npm --prefix services/bookstore run test`
- `npx --yes tsx --test tests/*.test.ts`
- `node scripts/library/validate-editions.mjs`
- `npm run build && npm run lint`
- Confirm zero occurrences of `OPENROUTER` in `.env.example` and zero Stripe/Web-Billing strings in a `VITE_COMMERCE_CHANNEL=play npm run build` bundle.
```

---

### Prompt B — In-Session Side-Quest Kickoff (Paste Directly Back Into This Chat)

If you prefer **me** to execute the Bookstore accessory integrations right here as an integrated side quest, reply with (or paste) this exact prompt:

```text
Proceed with the Bookstore Accessory Integrations side quest from DOCS/BOOKSTORE-SPEC-AND-HANDOFF-v3.0.md: implement ACC-1 (live catalogue merge + client installRemote progress/retry UI), ACC-2 (server CORS, rate limiting, security headers, audit logs, WAL backup script), ACC-3 (Ed25519 keygen CLI, key rotation ring, Docker/Caddy self-host kit), ACC-4 (launch package builder & validation for C004/C031/C032/C052), ACC-5 (Tauri 2 Android PluginHandle bridge between commerce.rs and CommercePlugin.kt), ACC-6 (Google Play CSV + RevenueCat v2 dry-run/apply provisioning CLI), ACC-7 (strictly tree-shaken web channel adapter), and ACC-8 (full end-to-end client ↔ Bookstore server ↔ mock RevenueCat v2 integration test). Verify with all unit + E2E tests, build, lint, and headless browser inspection.
```
