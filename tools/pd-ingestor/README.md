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
