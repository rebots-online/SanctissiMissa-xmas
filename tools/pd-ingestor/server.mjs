#!/usr/bin/env node
/**
 * SanctissiMissa — Local Admin Public-Domain Work Studio (Ollama + Ollama Cloud)
 *
 * Strictly loopback-bound (`127.0.0.1:8788`) for operator/local use ONLY.
 * Never deployed to end users and never touches end-user Lite bundles (D-v3-11).
 *
 * Usage:
 *   OLLAMA_HOST=http://127.0.0.1:11434 node tools/pd-ingestor/server.mjs
 *   # Or with Ollama Cloud models:
 *   OLLAMA_HOST=https://ollama.com OLLAMA_API_KEY=... node tools/pd-ingestor/server.mjs
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OllamaClient,
  assertSafePublicDomainUrl,
  buildCuratorSystemPrompt,
  loadAdminCatalogue,
  transformTextToEdition,
  writeIngestedPackage,
} from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const PORT = Number(process.env.PD_STUDIO_PORT ?? '8788');
const HOST = '127.0.0.1'; // Strictly loopback-only admin surface

const UI_HTML = readFileSync(resolve(HERE, 'index.html'), 'utf8');
const MAX_BODY = 12 * 1024 * 1024; // 12 MB for full public-domain book texts

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.byteLength;
      if (total > MAX_BODY) {
        reject(new Error('Request payload exceeds 12 MB limit'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

export function createAdminStudioServer(opts = {}) {
  const repoRoot = opts.repoRoot || REPO_ROOT;
  const ollama = opts.ollama || new OllamaClient();

  return createServer(async (req, res) => {
    const method = req.method || 'GET';
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

    try {
      if (method === 'GET' && url.pathname === '/') {
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
        });
        res.end(UI_HTML);
        return;
      }

      if (method === 'GET' && url.pathname === '/api/catalogue') {
        sendJson(res, 200, {
          works: loadAdminCatalogue(repoRoot),
          ollamaHost: ollama.host,
          hasApiKey: Boolean(ollama.apiKey),
        });
        return;
      }

      if (method === 'GET' && url.pathname === '/api/ollama/models') {
        try {
          const models = await ollama.listModels();
          sendJson(res, 200, { ok: true, host: ollama.host, models });
        } catch (err) {
          sendJson(res, 200, {
            ok: false,
            host: ollama.host,
            models: [],
            error: (err && err.message) || 'Could not reach Ollama',
          });
        }
        return;
      }

      if (method === 'POST' && url.pathname === '/api/fetch-pd') {
        const body = JSON.parse(await readBody(req));
        const safeUrl = assertSafePublicDomainUrl(body.url);
        const resp = await fetch(safeUrl, {
          headers: { 'user-agent': 'SanctissiMissa-PD-Studio/3.0 (Local Curatorial Tool)' },
        });
        if (!resp.ok) {
          sendJson(res, 502, { error: `Upstream PD fetch returned HTTP ${resp.status}` });
          return;
        }
        const text = await resp.text();
        sendJson(res, 200, {
          url: safeUrl,
          byteLength: Buffer.byteLength(text, 'utf8'),
          text,
        });
        return;
      }

      if (method === 'POST' && url.pathname === '/api/chat') {
        const body = JSON.parse(await readBody(req));
        const works = loadAdminCatalogue(repoRoot);
        const work = body.workId ? works.find((w) => w.id === body.workId) : null;
        const systemPrompt = buildCuratorSystemPrompt(work);
        const excerptNote = body.excerpt
          ? `\n\nCurrent loaded text excerpt (first 3000 chars):\n${String(body.excerpt).slice(0, 3000)}`
          : '';
        const messages = [
          { role: 'system', content: systemPrompt + excerptNote },
          ...(Array.isArray(body.messages) ? body.messages : []),
        ];
        const reply = await ollama.chat({
          model: body.model || process.env.OLLAMA_CHAT_MODEL || 'qwen3:8b',
          messages,
        });
        sendJson(res, 200, reply);
        return;
      }

      if (method === 'POST' && url.pathname === '/api/ingest') {
        const body = JSON.parse(await readBody(req));
        const works = loadAdminCatalogue(repoRoot);
        const work = works.find((w) => w.id === body.workId);
        if (!work) {
          sendJson(res, 404, { error: `Unknown workId: ${body.workId}` });
          return;
        }
        const pkg = transformTextToEdition(work, body.rawText, {
          editionId: body.editionId || undefined,
          provenance: body.provenance || undefined,
          rightsSummary: body.rightsSummary || undefined,
          language: body.language || 'en',
        });

        let embeddingsDoc = null;
        if (body.generateEmbeddings) {
          const embedModel = body.embedModel || process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text';
          const blocks = [];
          for (const sec of pkg.content.sections) {
            for (const blk of sec.blocks) {
              blocks.push({ sectionId: sec.id, blockId: blk.id, text: blk.text });
            }
          }
          const vectors = [];
          const batchSize = 16;
          for (let i = 0; i < blocks.length; i += batchSize) {
            const batch = blocks.slice(i, i + batchSize);
            const resEmb = await ollama.embed({
              model: embedModel,
              inputs: batch.map((b) => b.text),
            });
            for (let j = 0; j < batch.length; j++) {
              vectors.push({
                sectionId: batch[j].sectionId,
                blockId: batch[j].blockId,
                vector: resEmb.embeddings[j] ?? [],
              });
            }
          }
          embeddingsDoc = {
            schemaVersion: 1,
            editionId: pkg.editionId,
            embedModel,
            createdAt: new Date().toISOString(),
            dimensions: vectors[0]?.vector?.length ?? 0,
            vectors,
          };
        }

        const written = body.dryRun
          ? { packagePath: null, embeddingsPath: null, sha256: pkg.sha256, byteLength: pkg.byteLength }
          : writeIngestedPackage(repoRoot, pkg, embeddingsDoc);

        sendJson(res, 200, {
          editionId: pkg.editionId,
          sectionsCount: pkg.content.sections.length,
          blocksCount: pkg.content.sections.reduce((acc, s) => acc + s.blocks.length, 0),
          embeddingsCount: embeddingsDoc?.vectors.length ?? 0,
          sha256: pkg.sha256,
          byteLength: pkg.byteLength,
          written,
          preview: pkg.content.sections.slice(0, 2),
        });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      sendJson(res, 400, { error: (err && err.message) || 'Request failed' });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createAdminStudioServer();
  server.listen(PORT, HOST, () => {
    console.log(`SanctissiMissa Admin PD Work Studio running at http://${HOST}:${PORT}`);
    console.log(`Ollama endpoint: ${process.env.OLLAMA_HOST || 'http://127.0.0.1:11434'}`);
  });
}
