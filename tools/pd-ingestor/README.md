# SanctissiMissa Local Admin PD Work Studio (Ollama + Ollama Cloud)

Operator-only direct LAN tool for selecting public-domain Catholic works from the 61-work catalogue (`content/library/catalogue.seed.json`), fetching verified PD texts, discussing translations/commentary with **Ollama** (local or Ollama Cloud models), transforming them into canonical `EditionContent` v1 packages, and generating block embeddings.

> **Isolation guarantee (`D-v3-11`, architecture §L.27)**: This tool accepts direct requests on `192.168.0.0/24` and same-host requests at `127.0.0.1`, on TCP port `8788` by default. It has zero runtime npm dependencies and is never bundled into the end-user SanctissiMissa Lite app.

## Quick Start

From the repository root, start the studio with `npm run pd-studio` (equivalently `node tools/pd-ingestor/server.mjs`). On the host, open `http://127.0.0.1:8788`. On another device on `192.168.0.0/24`, open the LAN URL printed at startup, such as `http://192.168.0.187:8788` if that is the studio host's address. Use the actual printed address and port; DNS hostnames other than loopback `localhost`, cross-origin requests and other subnets are not accepted.

Allow inbound TCP port `8788` from `192.168.0.0/24` only in the host firewall (and retain local loopback access). Do not expose or forward the studio port publicly or through a reverse proxy. Set `PD_STUDIO_PORT` before launch to use another port and match the firewall rule to it.

### Option A — Local Ollama (Free, 100% offline)
```bash
ollama pull qwen3:8b
ollama pull nomic-embed-text
npm run pd-studio
# Open the localhost or LAN URL printed at startup.
```

### Option B — Ollama Cloud Models (e.g. `deepseek-v3.1:671b-cloud`, `qwen3-coder:480b-cloud`)
```bash
OLLAMA_HOST=https://ollama.com \
OLLAMA_API_KEY=<your-ollama-cloud-key> \
OLLAMA_CHAT_MODEL=deepseek-v3.1:671b-cloud \
npm run pd-studio
# Open the localhost or LAN URL printed at startup.
```

## Publishing Workflow
1. Select any of the 61 works on the left.
2. Discuss edition provenance / pre-1923 translations / liturgical commentary in the Ollama chat pane.
3. Fetch an allowlisted HTTPS public-domain text (Project Gutenberg, Internet Archive, CCEL, New Advent, Wikisource, Sacred Texts, Documenta Catholica Omnia) or paste text directly.
4. Click **Preview Transform**, optionally enable **Generate Ollama embeddings**, then click **Write Package to Bookstore** (writes `services/bookstore/data/packages/<editionId>.json` + optional `services/bookstore/data/embeddings/<editionId>.embeddings.json`).
5. Sign & verify activation with `npm --prefix services/bookstore run activate:check`.

## Ingestion state of every work (L.42)
The work list shows what is recorded for each catalogue work in every form. It reads the source register and the per-work snapshot manifests under `services/bookstore/acquisition/`; it never opens a package archive.

- **Chips on each row:** `Source: <status>`, `Reader: <blocks> blocks`, `Graph: <nodes> nodes / <edges> edges`, `Vectors: <embeddings>/<inputs>`. A work with no package shows `Reader: none`, `Graph: none`, `Vectors: none`; a work absent from the register shows `Source: not recorded`.
- **Header:** `Packages <n> of <catalogue count>; vectors <embeddings>/<inputs>; fully embedded <n>`, plus a line when the aggregate receipt is older than the per-work snapshots.
- **Filter `Not in every form`:** works with no acquired or corpus source, no package, no reader blocks, no embedding inputs, or fewer vectors than inputs.
- **Detail pane:** source completeness, rights, file count and bytes, snapshot time and counts, SQLite hash and checks, embedding policy. These are recorded counts only; completeness is established by digest-bound full-text review.
- **Latin corpus works (C062, C066, C067, C068):** ingested by the per-work pipeline (`scripts/library/triple_ingest.py`, L.33). Fetch, Preview and Stage are disabled for them here.

## Tracker (L.53)

**Tracker** in the header opens the books register: one row per catalogue work, its six steps
drawn as a strip (`Row`, `Fetched`, `Built`, `Embedded`, `Staged`, `Yours`) and one button.

- **Run** takes the book from its first unfinished step through `Staged`, one book at a time in
  the order pressed. It starts only the register's own files and the per-work pipeline below,
  downloads the embedding model the first time, and closes the embedding server it started.
  **Stop** ends it; the next **Run** carries on from where it was. A stopped row says why.
  It needs `python3` and the `zstd` command on this computer.
- Run never writes the operator's columns, a rights value, a decision or a hold, and never
  publishes. A package it stages carries `identityConfirmed: false` in `review.json`.
- **Show all columns** adds the spreadsheet's columns. Edits are saved per cell; when another
  tool changed the same cell first, both values are shown and nothing is overwritten.
- **Export** returns the workbook in `tools/` (`SanctissiMissa-Content-Acquisition-and-Archive-Register.xlsx`) with only the edited
  cells changed. **Import** lists the differences of an edited copy and applies the ticked ones.
- **Records:** `services/bookstore/acquisition/tracker/<catalogueId>.json`, one per work, written
  under a lock by the Studio (`studio`, and the operator's edits) and by
  `scripts/library/triple_ingest.py` (`pipeline`). While one computer works on a book, another
  leaves it alone; a claim with no sign of life for 30 minutes no longer counts, and
  `--take-over` overrides one. `--tracker <dir>` points the pipeline at other records.

## Loading the right text (L.48)

The Studio's source for a work is the file already acquired for it, not an address.

- **Acquired files.** Selecting a work lists every file the register
  (`services/bookstore/acquisition/triple-source-register.json`) records for it. A file is
  usable when it is a `.txt` or `.md` text row, is not marked `verified: false`, exists, and
  matches its recorded SHA-256. Anything else is shown with the reason it is not used.
  **Load acquired text** reads the ticked files on the server, cleans each file on its own
  (so the end marker of one volume never cuts the next) and joins them in register order.
  Files totalling more than 12,582,912 bytes are not staged together; tick single volumes.
- **Holds.** `services/bookstore/acquisition/source-holds.json` is the one list of sources
  that must not be used, read by the Studio and by `scripts/library/triple_ingest.py`. A
  hold with `repositoryPath: null` covers the whole work: its files, the address box, Fetch,
  Preview and Stage are all disabled and every route answers 409. A hold on one file leaves
  the work's other files usable. A held source is refused however it arrives: by its
  recorded address (any Gutenberg address of the same ebook number), by fetch, by paste or
  by upload. If the hold list is missing or unreadable, nothing is usable.
- **The address box** is never filled in automatically. Recorded addresses are listed under
  it; an allowed one has a **Use this address** button. Catalogue links are shown as pages
  to read, not as download addresses.
- **Is this the right text?** After loading, fetching or previewing, the page shows what the
  catalogue says beside what the text says: its first lines, word count per file, and
  language. Warnings are listed for front matter, a copyright notice dated 1931 or later,
  licence text, a list of links, a scanner notice, website navigation, and a text that starts
  mid-sentence.
- **Two checkboxes.** Stage stays disabled until "I compared this text with the catalogue
  entry" is ticked, and, when there are warnings, "I read the warnings and this text is
  still the one to stage". Both are cleared whenever the text changes. Staging an acquired
  file fails unless the staged word count equals the source word count exactly.

### Per-work pipeline phases

`python3 scripts/library/triple_ingest.py --manifest <register> --output <processed dir> --phase <phase>`

| Phase | What it does |
| --- | --- |
| `stage` | Builds `book.sqlite` for each work from its usable text files (needs `--corpus`). Held works get `HELD.json` and no package. Front matter and link-only paragraphs stay in the source record but are left out of the reader text. |
| `embed` | Adds vectors to staged packages from the running CPU embedder. Resumable. |
| `snapshot` | Stores each package under `snapshots/<sha>/` as `manifest.json` plus `book.sqlite.zst` (split into 3,000,000-byte parts when larger) and rewrites the receipt. Needs `zstd`. |
| `restore` | Rebuilds `book.sqlite` from the newest snapshot and verifies its checksum, so embedding can continue on another machine. Needs `zstd`. |

The script refuses to run (exit 2) when `source-holds.json` is missing or unreadable.
