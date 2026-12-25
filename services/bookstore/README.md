# SanctissiMissa Bookstore Service (`v3.0`)

Standalone Node TypeScript service implementing `DOCS/ARCHITECTURE/bookstore-service-20260913.md` and the v3.0 Anonymous Play Billing amendment (`D-v3-08` in `DOCS/MINUTES-AND-DECISIONS-v3.0-2026-12-06.md`).

## Key Capabilities

- **Zero-Sign-In Android Play Verification (`POST /v1/play/verify`)**: Verifies anonymous Google Play / RevenueCat customer IDs (`$RCAnonymousID:...` or Play-scoped customer ID) server-side via RevenueCat v2 before issuing Ed25519-signed `OfflineLicense` grants and short-lived scoped download tokens.
- **Optional OIDC Bearer Auth**: Supports standard OIDC JWKS verification (`RS256`, `ES256`, `EdDSA`) for future or web-channel accounts.
- **RevenueCat v2 Reconciliation & Webhooks**: Timing-safe webhook authentication (`POST /v1/webhooks/revenuecat`), SQLite WAL ledger (`node:sqlite`), idempotent event deduplication, and refund/overlap isolation (revoking a subscription never revokes permanent single-book ownership).
- **Ed25519 Signed Editions & Range Resume**: Cryptographically signed `EditionManifest` records, verified SHA-256 package streaming with HTTP `Range` (`206 Partial Content`) resume, and free permanent access for Haydock (`C002`).

## Commands

```bash
npm test
npm run build
npm run sign:edition -- --input <edition.json> --out <manifest.json>
```
