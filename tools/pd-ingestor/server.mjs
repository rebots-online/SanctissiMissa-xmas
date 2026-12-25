#!/usr/bin/env node
/**
 * SanctissiMissa — Local Admin Public-Domain Work Studio (Ollama + Ollama Cloud)
 *
 * Operator-only direct IPv4 access on 192.168.0.0/24 or local 127.0.0.1 (port 8788 by default).
 * Never deployed to end users and never touches end-user Lite bundles (D-v3-11).
 *
 * Usage (from the repository root):
 *   OLLAMA_HOST=http://127.0.0.1:11434 npm run pd-studio
 *   # Or with Ollama Cloud models:
 *   OLLAMA_HOST=https://ollama.com OLLAMA_API_KEY=... npm run pd-studio
 */
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OllamaClient,
  assertSafePublicDomainUrl,
  fetchPublicDomainText,
  sha256Hex,
  buildCuratorSystemPrompt,
  loadAdminCatalogue,
  loadIngestionState,
  describeSourceText,
  findForeignMaterial,
  heldAddress,
  listAcquiredSources,
  loadAcquiredText,
  matchHeldText,
  stagedWords,
  transformTextToEdition,
  writeIngestedPackage,
} from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const PORT = Number(process.env.PD_STUDIO_PORT ?? '8788');
const HOST = '0.0.0.0'; // Each request is gated by the actual socket endpoints.
const LOOPBACK = '127.0.0.1';

function normalizeIPv4(address) {
  if (typeof address !== 'string') return null;
  const ipv4 = address.startsWith('::ffff:') ? address.slice(7) : address;
  return isIPv4(ipv4) ? ipv4 : null;
}

function isLanAddress(address) {
  return Boolean(address && address.split('.').slice(0, 3).join('.') === '192.168.0');
}

function hasDirectAccess(req) {
  const local = normalizeIPv4(req.socket.localAddress);
  const remote = normalizeIPv4(req.socket.remoteAddress);
  return (local === LOOPBACK && remote === LOOPBACK) || (isLanAddress(local) && isLanAddress(remote));
}

function hasSameOrigin(req) {
  const local = normalizeIPv4(req.socket.localAddress);
  const port = req.socket.localPort;
  const host = req.headers.host;
  const addresses = local === LOOPBACK ? [LOOPBACK, 'localhost'] : [local];
  const validHosts = addresses.flatMap((address) => port === 80 ? [`${address}:${port}`, address] : [`${address}:${port}`]);
  return validHosts.includes(host) && (req.headers.origin === undefined || req.headers.origin === `http://${host}`);
}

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

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// L.48 point 12(a): a work under a whole-work hold is refused by every door.
function assertWorkNotHeld(repoRoot, catalogueId) {
  const listing = listAcquiredSources(repoRoot, catalogueId);
  if (listing.workHold) throw httpError(409, `Work ${catalogueId} is held: ${listing.workHold}`);
  return listing;
}

function assertTextNotHeld(repoRoot, text) {
  const match = matchHeldText(repoRoot, text);
  if (match) throw httpError(409, `This text is the held file ${match.heldPath}: ${match.reason}`);
}

function assertAddressNotHeld(repoRoot, url) {
  const match = heldAddress(repoRoot, url);
  if (match) throw httpError(409, `This address is the held source ${match.heldPath}: ${match.reason}`);
}

function recordedAddresses(listing) {
  const seen = new Set();
  const out = [];
  for (const file of listing.files) {
    if (file.reason === 'held') continue;
    for (const url of [file.retrievedUrl, file.sourceUrl]) {
      if (typeof url !== 'string' || !url || seen.has(url)) continue;
      seen.add(url);
      let usable = true;
      try { assertSafePublicDomainUrl(url); } catch { usable = false; }
      let host = '';
      try { host = new URL(url).hostname; } catch { host = url; }
      out.push({ url, usable, host });
    }
  }
  return out;
}

export function createAdminStudioServer(opts = {}) {
  const repoRoot = opts.repoRoot || REPO_ROOT;
  const ollama = opts.ollama || new OllamaClient();
  const fetchImpl = opts.fetchImpl || fetch;

  return createServer(async (req, res) => {
    if (!hasDirectAccess(req)) {
      sendJson(res, 403, { error: 'PD Work Studio is restricted to 192.168.0.0/24 and local loopback' });
      return;
    }
    if (!hasSameOrigin(req)) {
      sendJson(res, 403, { error: 'Direct same-origin PD Work Studio access required' });
      return;
    }

    const method = req.method || 'GET';
    const url = new URL(req.url || '/', `http://${req.headers.host}`);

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
          ingestion: loadIngestionState(repoRoot),
          ollamaHost: ollama.host,
          hasApiKey: Boolean(ollama.apiKey),
        });
        return;
      }

      if (method === 'GET' && url.pathname === '/api/ollama/models') {
        try {
          const models = await ollama.listModels();
          sendJson(res, 200, { ok: true, host: ollama.host, models, preferredChatModel: process.env.OLLAMA_CHAT_MODEL || 'qwen3:8b' });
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

      if (method === 'GET' && url.pathname === '/api/acquired') {
        const listing = listAcquiredSources(repoRoot, url.searchParams.get('catalogueId') || '');
        sendJson(res, 200, { ...listing, recordedAddresses: recordedAddresses(listing) });
        return;
      }

      if (method === 'POST' && url.pathname === '/api/load-acquired') {
        const body = JSON.parse(await readBody(req));
        if (typeof body.catalogueId !== 'string' || !body.catalogueId) throw httpError(400, 'catalogueId is required');
        assertWorkNotHeld(repoRoot, body.catalogueId);
        const { parts, ...loaded } = loadAcquiredText(repoRoot, body.catalogueId, body.repositoryPaths);
        sendJson(res, 200, { ...loaded, identity: describeSourceText(parts), warnings: findForeignMaterial(parts) });
        return;
      }

      if (method === 'POST' && url.pathname === '/api/fetch-pd') {
        const body = JSON.parse(await readBody(req));
        if (typeof body.catalogueId !== 'string' || !body.catalogueId) throw httpError(400, 'catalogueId is required');
        assertWorkNotHeld(repoRoot, body.catalogueId);
        assertAddressNotHeld(repoRoot, assertSafePublicDomainUrl(body.url));
        const result = await fetchPublicDomainText(body.url, fetchImpl);
        assertAddressNotHeld(repoRoot, result.url);
        assertTextNotHeld(repoRoot, result.text);
        sendJson(res, 200, { ...result, identity: describeSourceText([result.text]), warnings: findForeignMaterial([result.text]) });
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
        assertWorkNotHeld(repoRoot, work.catalogueId);
        if (!body.dryRun && (typeof body.provenance !== 'string' || !body.provenance.trim())) {
          throw new Error('Explicit source provenance required before staging');
        }
        // L.48 point 4: an acquired file is read by the server, never supplied by the browser.
        const acquired = body.acquired && Array.isArray(body.acquired.repositoryPaths)
          ? loadAcquiredText(repoRoot, work.catalogueId, body.acquired.repositoryPaths) : null;
        if (!acquired && typeof body.rawText !== 'string') throw new Error('Source text is required');
        const rawText = acquired ? acquired.text : body.rawText;
        if (!acquired) assertTextNotHeld(repoRoot, rawText);
        const parts = acquired ? acquired.parts : [rawText];
        const identity = describeSourceText(parts);
        const warnings = findForeignMaterial(parts);
        if (!body.dryRun) {
          if (body.identityConfirmed !== true) throw httpError(400, 'Confirm the text identity before staging');
          if (warnings.length > 0 && body.warningsAcknowledged !== true) throw httpError(400, 'Acknowledge the warnings before staging');
        }
        const sourceSha256 = acquired ? acquired.sha256 : sha256Hex(Buffer.from(rawText, 'utf8'));
        const pkg = transformTextToEdition(work, rawText, {
          editionId: body.editionId || undefined,
          provenance: body.provenance || undefined,
          rightsSummary: body.rightsSummary || undefined,
          language: body.language || 'en',
          ...(acquired ? { cleanedText: acquired.cleanedText } : {}),
        });
        const staged = acquired ? stagedWords(pkg.content) : null;
        if (acquired && staged !== acquired.words) {
          throw httpError(500, `Staged words ${staged} differ from source words ${acquired.words}`);
        }
        const normalizedSource = {
          sha256: sourceSha256, rawText,
          ...(acquired ? { sourceUrl: null, acquiredFiles: acquired.files, stagedWords: staged } : {}),
          ...(!acquired && body.source?.sha256 === sourceSha256 ? {
            sourceUrl: assertSafePublicDomainUrl(body.source.sourceUrl),
            resolvedUrl: assertSafePublicDomainUrl(body.source.resolvedUrl),
          } : {}),
        };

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
          let dimensions = null;
          const batchSize = 16;
          for (let i = 0; i < blocks.length; i += batchSize) {
            const batch = blocks.slice(i, i + batchSize);
            const resEmb = await ollama.embed({
              model: embedModel,
              inputs: batch.map((b) => b.text),
            });
            if (!Array.isArray(resEmb.embeddings) || resEmb.embeddings.length !== batch.length ||
                !resEmb.embeddings[0]?.length || resEmb.embeddings.some((v) => !Array.isArray(v) ||
                    v.length !== resEmb.embeddings[0].length || !v.every(Number.isFinite) ||
                    (dimensions !== null && v.length !== dimensions))) {
              throw new Error('Embedding batch count, dimensions or values invalid');
            }
            dimensions = resEmb.embeddings[0].length;
            for (let j = 0; j < batch.length; j++) {
              vectors.push({
                sectionId: batch[j].sectionId,
                blockId: batch[j].blockId,
                vector: resEmb.embeddings[j],
              });
            }
          }
          embeddingsDoc = {
            schemaVersion: 1,
            editionId: pkg.editionId,
            embedModel,
            indexRole: 'noncanonical-legacy-ollama',
            dimensions: vectors[0]?.vector?.length ?? 0,
            vectors,
          };
        }

        const written = body.dryRun
          ? { packagePath: null, embeddingsPath: null, sha256: pkg.sha256, byteLength: pkg.byteLength }
          : writeIngestedPackage(repoRoot, pkg, embeddingsDoc, normalizedSource);

        sendJson(res, 200, {
          editionId: pkg.editionId,
          sectionsCount: pkg.content.sections.length,
          blocksCount: pkg.content.sections.reduce((acc, s) => acc + s.blocks.length, 0),
          embeddingsCount: embeddingsDoc?.vectors.length ?? 0,
          sha256: pkg.sha256,
          byteLength: pkg.byteLength,
          written,
          reviewStatus: 'Completeness unreviewed; not publishable',
          identity,
          warnings,
          ...(acquired ? { words: acquired.words, stagedWords: staged, acquiredFiles: acquired.files } : {}),
          preview: pkg.content.sections.slice(0, 2),
        });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      sendJson(res, (err && err.status) || 400, { error: (err && err.message) || 'Request failed' });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createAdminStudioServer();
  server.listen(PORT, HOST, () => {
    const actualPort = server.address().port;
    console.log(`SanctissiMissa Admin PD Work Studio running at http://${LOOPBACK}:${actualPort}`);
    try {
      const lanAddresses = new Set();
      for (const addresses of Object.values(networkInterfaces())) {
        for (const entry of addresses || []) {
          const address = normalizeIPv4(entry.address);
          if (!entry.internal && isLanAddress(address)) lanAddresses.add(address);
        }
      }
      for (const address of lanAddresses) console.log(`LAN: http://${address}:${actualPort}`);
      if (lanAddresses.size === 0) console.log('No LAN address currently available in 192.168.0.0/24.');
    } catch {
      console.log("LAN address discovery unavailable; use this host's 192.168.0.x address if configured.");
    }
    console.log(`Ollama endpoint: ${process.env.OLLAMA_HOST || 'http://127.0.0.1:11434'}`);
  });
}
