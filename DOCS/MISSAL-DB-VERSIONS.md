# missal.db — descriptive version history

> **This file is the version history of `assets/missal.db` itself.**
> Every ingest of the corpus adds an entry here, and the same identity is
> **mirrored inside the database file** in the `corpus_meta` table
> (`corpus_version`, `built_at`, `vendored_commit`, `ingest_script_sha`,
> `files`, `sections`, `description`) — the db self-describes, so any copy
> of the binary can be interrogated for exactly which corpus it is.
>
> **Why this ledger exists:** `missal.db`'s contents are a function of the
> vendored Divinum Officium snapshot plus the ingest script — on
> 2026-08-15 an entire source file (`missa/Latin/Ordo/Prayers.txt`, the
> home of the Asperges and the Mass Confiteor/Alleluia) was silently
> absent from every corpus ever built because the ingest never listed it,
> and nothing about the file's name or contents revealed that. **The
> corpus artifact must be semantically and version named** — its identity
> belongs in its name and inside its bytes, not implied by the app version
> that ships it. Runtime surfaces (About/splash) should read
> `corpus_meta.corpus_version` and show it.

## Entry format

One entry per ingest, newest first:

- `corpus-<version>` — the identity row written into `corpus_meta`.
- What changed in the corpus and why.
- Vendored Divinum Officium commit the snapshot was at.
- Scale (files / sections) and where the app first shipped it.

## Entries

### corpus-2026.12.24-1555 — The Bible is whole and each verse sits beside its own translation (L.51)

- **Fixed:** the previous corpus lacked 43 chapters (1,056 Latin verses), lacked 1,121 English verses and filed 4,772 English verses under the wrong number in 24 of the 73 books. The cause was the defective `VENDORED/douay-rheims/EntireBible-DR.json`, now deleted. English now comes from the Challoner Douay-Rheims of Project Gutenberg eBook 1581 (`VENDORED/douay-rheims-challoner/pg1581.txt`), paired with the Clementine Vulgate by number except in the 18 chapters of §L.51.4. Latin editing marks are cleaned (§L.51.2). Three unnumbered passages are rows numbered 0.
- **Scale:** 73 books, 1,334 chapters, 35,812 verse rows. 20,955 Haydock notes (25,098 COMMENTS_ON edges in all) and 815 Catena Aurea notes; 33,793 CITES edges.
- **Built by** `npm run bible:rebuild` from the predecessor, not from a full ingest (Divinum Officium is not vendored here). Every Mass, Office and concept row is byte-identical (fingerprint F `2a18b90269979266d4df78cff26be819ec23363483980dee926821cd4036c60d`, equal before and after). `corpus_meta.vendored_commit` is therefore unchanged.
- **Checked by** `npm run bible:verify`, which now also runs inside `scripts/sync-db.mjs` before every dev run, stamp and build.
- SHA-256: `0ca3a578bc69feafe51257e4f950f7fdc563995982c67617a45fe81bc06b4238`; 221,220,864 bytes; 14 parts in `build-input/`. Predecessor SHA-256: `9c35b030e7c228660d77acc1e82d7dbac2e4ba0e03e54ac9b0265d11ee05f57b`.

### corpus-2026.12.17-0845 — Prayer directives injected by an `s///` transform are resolved

- **Fixed:** a directive that an include's `s///` replacement injects (for example `&Gloria` in `Commune/C12#Responsory3`) was stored unresolved, because the resolver ran before the transform. It is now resolved, so the reader shows the Gloria Patri instead of `&Gloria`. `s///` replacements are read the way Perl reads them, so visible engine escapes are printed as written: `9 \u\1.` becomes `9 Væ ánimæ eórum…`, `R. \uin quem crédidi` becomes `R. In quem crédidi`, `R. \udecórem índuit.` becomes `R. Decórem índuit.`.
- **Changed rows:** 15 of 36,037 (20 language cells) in three classes: 6 injected-directive cells, 7 case or back-reference cells, 6 other-escape cells. No row keeps a stray backslash; `scripts/audit-directives.mjs` exits 0.
- Vendored Divinum Officium commit: `1022c77c217b`.
- Scale: 2,893 files / 36,037 sections. Ingest script sha `69b9df94cc76`, resolver sha `9af63ef6f80f`.
- SHA-256: `9c35b030e7c228660d77acc1e82d7dbac2e4ba0e03e54ac9b0265d11ee05f57b`; the `assets/` and `public/` copies are identical. The predecessor (`d4984e55…3850c`, corpus-2026.12.13-0806) is preserved under `~/outbox/sanctissimissa/`.
- First shipped in: the release built from this source.

### corpus-2026.08.16-1459 — `#` sub-heading markers stripped from section text

- **Fixed:** DO's `#` sub-heading lines inside `[Section]` bodies
  (`# Asperges me`, `#Vidi aquam`, …) leaked into `text_blocks` as literal
  leading-`#` body lines — 85 sections rendered a `# …` line in the reader
  (operator report 2026-08-16). `resolveLang` now strips `^\s*#` lines at
  resolve time, both languages; the reader already shows each section's own
  heading, so the marker duplicated it. Verified post-ingest: 0 text blocks
  carry `#` lines (was 85); `Ordo/Prayers#Asperges me` now opens directly
  with `Ant. Aspérges me…`.
- Section count unchanged (32,126): no sections were added or removed —
  this is a text-content-only rebuild.
- Vendored Divinum Officium commit: `db7d02896e78`.
- Scale: 2,451 files / 32,126 sections. Ingest script sha `077b8986fdb9`.
- First shipped in: the release built after this stamp.

### corpus-2026.08.16-0902 — Ordo/Prayers ingested; subway stops gain their text homes

- **Added:** `Ordo/Prayers` file — the 51 sections of
  `missa/Latin/Ordo/Prayers.txt` with English twins (`[Asperges me]`,
  `[Vidi aquam]`, the Mass `[Confiteor]`, `[Alleluia]`, `[IteMissa]`,
  `[Ultima Evangelium]`, …). These are the text homes of the subway map's
  Asperges/Confiteor/Alleluia stops; before this ingest they did not exist
  in the corpus at all (D14 root cause).
- First shipped in: the release built after `71e4b688` (v1.33.x).
- Vendored Divinum Officium commit: `db7d02896e78`.
- Scale: 2,451 files / 32,126 sections. Ingest script sha `455c3bccd219`.
- This entry is also the ledger's boundary marker: **corpora built before
  this stamp carry no `corpus_meta` table and no version identity** —
  including every db shipped through v1.32.80451. Their contents can only
  be inferred from the app version that embedded them.

### Pre-ledger corpora (retroactive, unversioned)

- `missal.db` builds from ingest v1 (July 2026) through v1.32.80451
  (2026-08-15) exist only as LFS objects tied to their release commits.
  Notable known corpus states in that span, reconstructable from
  `DOCS/CORPUS-SCHEMA.md`, `DOCS/CORPUS-FILL-LOG.md` and git history:
  - ingest v3 + office plane (2026-07-18) — `office_skeletons`,
    `office_psalm_schema`, `office_nocturn_versicle` tables; the runtime
    OfficeEngine era.
  - Ordo English ordinal pairing fix (2026-08-02, BUGS #13) — the
    Ordinary's English columns populated.
  - 2026-08-15 rebuilds during the differential-probe remediation —
    identical schema; the office fixes of that date were engine-side, not
    corpus-side.
