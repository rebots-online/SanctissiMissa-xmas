# SanctissiMissa pricing

Single configurable source: `content/library/commerce.seed.json`, `products[].priceUSD` (USD). A price changes only there, then is pushed to the stores as described below. Operator decision 2026-12-17.

| Price (USD) | Products | Count | Example identifier |
|---|---|---|---|
| 1.99 | book / collection edition | 8 | `mba.robin.sanctissimissa.iap.book.collection-confession-and-communion` |
| 2.99 | paid book or collection edition (61) and the monthly all-library subscription | 61 | `mba.robin.sanctissimissa.iap.book.a-full-catechism-of-the-catholic-religion-en` |
| 4.99 | 500-credit pack | 1 | `mba.robin.sanctissimissa.consumable.roche_credits_500` |
| 9.99 | bundles (7), companion unlock (1), 1,100-credit pack (1) | 9 | `mba.robin.sanctissimissa.consumable.roche_credits_1100` |
| 14.99 | subscription | 1 | `mba.robin.sanctissimissa.sub.study_library_all_annual` |

Haydock (C002) is free: no product, no price.

## How a price change propagates

1. Edit `priceUSD` in `content/library/commerce.seed.json` and commit.
2. RevenueCat project `proja6953637`: prices are read from the store, so update the product in Google Play Console (through RevenueCat's store tools) and in Web Billing.
3. The app never stores a price; it shows what RevenueCat returns.

Live status is recorded in `DOCS/RELEASE-REPORT-SM-RC-20261216.1.md`.
