import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';

import {
  OllamaClient,
  assertSafePublicDomainUrl,
  loadAdminCatalogue,
  stripPublicDomainBoilerplate,
  transformTextToEdition,
} from '../tools/pd-ingestor/lib.mjs';
import { createAdminStudioServer } from '../tools/pd-ingestor/server.mjs';

const REPO_ROOT = resolve(import.meta.dirname, '..');

test('PD Ingestor enforces allowlisted HTTPS URLs and strips Gutenberg boilerplate cleanly', () => {
  assert.equal(
    assertSafePublicDomainUrl('https://www.gutenberg.org/cache/epub/3296/pg3296.txt'),
    'https://www.gutenberg.org/cache/epub/3296/pg3296.txt',
  );
  assert.throws(() => assertSafePublicDomainUrl('http://www.gutenberg.org/x.txt'), /https/);
  assert.throws(() => assertSafePublicDomainUrl('https://127.0.0.1/secret'), /private|IP/);
  assert.throws(() => assertSafePublicDomainUrl('https://evil.example/book.txt'), /allowlisted/);

  const raw = [
    'Project Gutenberg eBook header noise',
    '*** START OF THE PROJECT GUTENBERG EBOOK CITY OF GOD ***',
    'BOOK I',
    '',
    'Most glorious is the City of God, whether in this passing age or in that fixed stability of her eternal seat.',
    '',
    'CHAPTER I',
    '',
    'Of the adversaries of the name of Christ, whom the barbarians for Christ’s sake spared.',
    '*** END OF THE PROJECT GUTENBERG EBOOK CITY OF GOD ***',
    'License footer noise',
  ].join('\n');

  const cleaned = stripPublicDomainBoilerplate(raw);
  assert.doesNotMatch(cleaned, /header noise|License footer/);

  const works = loadAdminCatalogue(REPO_ROOT);
  assert.equal(works.length, 61);
  const cityOfGod = works.find((w: { catalogueId: string }) => w.catalogueId === 'C005');
  assert.ok(cityOfGod);

  const pkg = transformTextToEdition(cityOfGod, raw);
  assert.equal(pkg.editionId, 'city-of-god-en');
  assert.equal(pkg.content.sections.length, 2);
  assert.equal(pkg.sha256.length, 64);
  assert.ok(pkg.byteLength > 100);
});

test('Admin PD Studio server connects to Ollama local/cloud API for chat, models, and block embeddings', async (t) => {
  let receivedAuth: string | undefined;
  const mockOllama = createServer((req, res) => {
    receivedAuth = req.headers.authorization;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      if (req.url === '/api/tags') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ models: [{ name: 'deepseek-v3.1:671b-cloud', size: 0 }] }));
        return;
      }
      if (req.url === '/api/chat') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            model: 'deepseek-v3.1:671b-cloud',
            message: { role: 'assistant', content: 'Marcus Dods (1871) translation is public domain.' },
            done_reason: 'stop',
          }),
        );
        return;
      }
      if (req.url === '/api/embed') {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { input: string[] };
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            model: 'nomic-embed-text',
            embeddings: body.input.map(() => [0.1, 0.2, 0.3]),
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });

  await new Promise<void>((r) => mockOllama.listen(0, '127.0.0.1', r));
  const ollamaPort = (mockOllama.address() as AddressInfo).port;
  const ollama = new OllamaClient({
    host: `http://127.0.0.1:${ollamaPort}`,
    apiKey: 'ollama_cloud_test_key',
  });

  const studio = createAdminStudioServer({ repoRoot: REPO_ROOT, ollama });
  await new Promise<void>((r) => studio.listen(0, '127.0.0.1', r));
  const studioPort = (studio.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${studioPort}`;

  const tmp = mkdtempSync(join(tmpdir(), 'sm-pd-studio-'));
  t.after(async () => {
    await new Promise<void>((r) => studio.close(() => r()));
    await new Promise<void>((r) => mockOllama.close(() => r()));
    rmSync(tmp, { recursive: true, force: true });
  });

  const modelsRes = await fetch(`${base}/api/ollama/models`).then((r) => r.json());
  assert.equal(modelsRes.ok, true);
  assert.equal(modelsRes.models[0].name, 'deepseek-v3.1:671b-cloud');
  assert.equal(receivedAuth, 'Bearer ollama_cloud_test_key');

  const chatRes = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      workId: 'work-c005',
      model: 'deepseek-v3.1:671b-cloud',
      messages: [{ role: 'user', content: 'Which PD translation of City of God is cleanest?' }],
    }),
  }).then((r) => r.json());
  assert.match(chatRes.content, /Marcus Dods/);

  const ingestRes = await fetch(`${base}/api/ingest`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      workId: 'work-c005',
      rawText: 'BOOK I\n\nGlorious things are spoken of thee, O City of God.',
      generateEmbeddings: true,
      embedModel: 'nomic-embed-text',
      dryRun: true,
    }),
  }).then((r) => r.json());
  assert.equal(ingestRes.editionId, 'city-of-god-en');
  assert.equal(ingestRes.embeddingsCount, 1);
  assert.equal(ingestRes.sha256.length, 64);

  const html = await fetch(`${base}/`).then((r) => r.text());
  assert.match(html, /Local Admin PD Work Studio/);
  assert.ok(readFileSync(resolve(REPO_ROOT, 'tools/pd-ingestor/README.md'), 'utf8').includes('OLLAMA_HOST'));
});
