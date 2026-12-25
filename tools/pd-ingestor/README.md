# SanctissiMissa Local Admin PD Work Studio (Ollama + Ollama Cloud)

Operator-only local tool for selecting public-domain Catholic works from the 61-work catalogue (`content/library/catalogue.seed.json`), fetching verified PD texts, discussing translations/commentary with **Ollama** (local or Ollama Cloud models), transforming them into canonical `EditionContent` v1 packages, and generating block embeddings.

> **Isolation guarantee (`D-v3-11`)**: This tool binds strictly to `127.0.0.1:8788`, has zero runtime npm dependencies, and is never bundled into the end-user SanctissiMissa Lite app.

## Quick Start

### Option A — Local Ollama (Free, 100% offline)
```bash
ollama pull qwen3:8b
ollama pull nomic-embed-text
node tools/pd-ingestor/server.mjs
# Open http://127.0.0.1:8788
```

### Option B — Ollama Cloud Models (e.g. `deepseek-v3.1:671b-cloud`, `qwen3-coder:480b-cloud`)
```bash
OLLAMA_HOST=https://ollama.com \
OLLAMA_API_KEY=<your-ollama-cloud-key> \
OLLAMA_CHAT_MODEL=deepseek-v3.1:671b-cloud \
node tools/pd-ingestor/server.mjs
# Open http://127.0.0.1:8788
```

## Publishing Workflow
1. Select any of the 61 works on the left.
2. Discuss edition provenance / pre-1923 translations / liturgical commentary in the Ollama chat pane.
3. Fetch an allowlisted HTTPS public-domain text (Project Gutenberg, Internet Archive, CCEL, New Advent, Wikisource, Sacred Texts, Documenta Catholica Omnia) or paste text directly.
4. Click **Preview Transform**, optionally enable **Generate Ollama embeddings**, then click **Write Package to Bookstore** (writes `services/bookstore/data/packages/<editionId>.json` + optional `services/bookstore/data/embeddings/<editionId>.embeddings.json`).
5. Sign & verify activation with `npm --prefix services/bookstore run activate:check`.
