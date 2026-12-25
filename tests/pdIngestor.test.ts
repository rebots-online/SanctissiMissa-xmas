import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';

import {
  OllamaClient,
  assertSafePublicDomainUrl,
  describeSourceText,
  findForeignMaterial,
  heldAddress,
  listAcquiredSources,
  loadAcquiredText,
  loadAdminCatalogue,
  loadIngestionState,
  matchHeldText,
  sourceWords,
  stagedWords,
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
  assert.equal(works.length, 68);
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

  mockOllama.keepAliveTimeout = 0; // a busy machine can leave the connection idle past the default 5 s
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

// ---------------------------------------------------------------------------
// L.48 — acquired files as the source, one hold list, identity and warnings.
// Fixtures are built in a temporary repository root; nothing touches the network.
// ---------------------------------------------------------------------------
const ACQ = 'services/bookstore/acquisition';
const sha = (text: string) => createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');

function prose(seed: string, words: number): string {
  const vocab = 'the city of god and his mercy is for all that was not with which it he to'.split(' ');
  const out: string[] = [];
  let n = 0;
  for (const ch of seed) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  for (let i = 0; i < words; i++) {
    n = (n * 137 + 71) % 9973;
    out.push(i % 7 === 3 ? `${seed}${n}` : vocab[n % vocab.length]);
    if (i % 60 === 59) out.push('\n\n');
  }
  return `Most glorious ${out.join(' ').replace(/ \n\n /g, '.\n\n')}.`;
}

const gutenberg = (title: string, body: string) => [
  `The Project Gutenberg eBook of ${title}`,
  `*** START OF THE PROJECT GUTENBERG EBOOK ${title.toUpperCase()} ***`,
  body,
  `*** END OF THE PROJECT GUTENBERG EBOOK ${title.toUpperCase()} ***`,
  'Licence footer noise',
].join('\n');

function fixtureRoot(opts: { holds?: unknown } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'sm-l48-'));
  const put = (rel: string, text: string) => {
    mkdirSync(resolve(root, rel, '..'), { recursive: true });
    writeFileSync(resolve(root, rel), text);
    return { repositoryPath: rel, path: rel, sha256: sha(text), bytes: Buffer.byteLength(text), format: 'text', verified: true };
  };
  const vol1 = gutenberg('Volume One', `BOOK I\n\n${prose('alpha', 500)}`);
  const vol2 = gutenberg('Volume Two', `BOOK II\n\n${prose('beta', 600)}`);
  const heldText = gutenberg('Held Book', `Copyright (C) 2002 by Someone\n\n${prose('held', 3000)}`);
  const fileHeld = prose('other', 700);
  const good = prose('good', 700);
  const twin = prose('twin', 800);
  const works = [
    { catalogueId: 'T001', sources: [
      { ...put(`${ACQ}/inbox/T001/a/vol1.txt`, vol1), sourceUrl: 'https://www.gutenberg.org/ebooks/111', retrievedUrl: 'https://www.gutenberg.org/cache/epub/111/pg111.txt' },
      { ...put(`${ACQ}/inbox/T001/a/vol2.txt`, vol2), sourceUrl: 'https://example.org/not-allowed' },
      { ...put(`${ACQ}/inbox/T001/a/unverified.txt`, 'x y z'), verified: false },
      { ...put(`${ACQ}/inbox/T001/a/page.html`, '<p>x</p>'), format: 'html' },
      { repositoryPath: `${ACQ}/inbox/T001/a/gone.txt`, sha256: sha('gone'), bytes: 4, format: 'text', verified: true },
      { ...put(`${ACQ}/inbox/T001/a/changed.txt`, 'changed text'), sha256: sha('something else') },
    ] },
    { catalogueId: 'T002', sources: [
      { ...put(`${ACQ}/inbox/T002/a/held.txt`, heldText), sourceUrl: 'https://www.gutenberg.org/ebooks/5657', retrievedUrl: 'https://www.gutenberg.org/ebooks/5657.txt.utf-8' },
    ] },
    { catalogueId: 'T003', sources: [
      put(`${ACQ}/inbox/T003/a/other-translation.md`, fileHeld),
      put(`${ACQ}/inbox/T003/a/good.txt`, good),
    ] },
    { catalogueId: 'T004', sources: [put(`${ACQ}/inbox/T004/a/twin-held.txt`, twin)] },
    { catalogueId: 'T005', sources: [put(`${ACQ}/inbox/T005/a/twin-good.txt`, twin)] },
  ];
  writeFileSync(resolve(root, ACQ, 'triple-source-register.json'), JSON.stringify({ works }));
  const holds = opts.holds === undefined ? { schemaVersion: 1, holds: [
    { catalogueId: 'T002', repositoryPath: null, reason: 'copyrighted 2002 edition' },
    { catalogueId: 'T003', repositoryPath: `${ACQ}/inbox/T003/a/other-translation.md`, reason: 'a different translation' },
    { catalogueId: 'T004', repositoryPath: null, reason: 'twin held' },
  ] } : opts.holds;
  if (holds !== null) writeFileSync(resolve(root, ACQ, 'source-holds.json'), typeof holds === 'string' ? holds : JSON.stringify(holds));
  mkdirSync(resolve(root, 'content/library'), { recursive: true });
  mkdirSync(resolve(root, 'services/bookstore/data'), { recursive: true });
  writeFileSync(resolve(root, 'content/library/catalogue.seed.json'), JSON.stringify({ works: ['T001', 'T002', 'T003'].map((id) => ({
    id: `work-${id.toLowerCase()}`, catalogueId: id, title: `Test Work ${id}`, author: 'Author', sourceUrls: [], publication: 'candidate',
  })) }));
  writeFileSync(resolve(root, 'content/library/editions.json'), JSON.stringify({ editions: [] }));
  writeFileSync(resolve(root, 'services/bookstore/data/catalog.json'), JSON.stringify({ editions: [] }));
  return { root, vol1, vol2, heldText, good, twin };
}

test('L.48 acquired sources: every reason is reported and volumes survive joining', (t) => {
  const fx = fixtureRoot();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));

  const listing = listAcquiredSources(fx.root, 'T001');
  assert.deepEqual(listing.files.map((f) => f.reason), [null, null, 'unverified', 'not-text', 'missing-file', 'hash-mismatch']);
  assert.equal(listing.workHold, null);
  assert.equal(listing.files.filter((f) => f.eligible).length, 2);

  const held = listAcquiredSources(fx.root, 'T002');
  assert.equal(held.workHold, 'copyrighted 2002 edition');
  assert.equal(held.files[0].reason, 'held');
  const fileHold = listAcquiredSources(fx.root, 'T003');
  assert.equal(fileHold.workHold, null);
  assert.deepEqual(fileHold.files.map((f) => f.reason), ['held', null]);
  assert.equal(fileHold.files[0].holdReason, 'a different translation');

  const p1 = `${ACQ}/inbox/T001/a/vol1.txt`;
  const p2 = `${ACQ}/inbox/T001/a/vol2.txt`;
  const both = loadAcquiredText(fx.root, 'T001', [p2, p1]);
  assert.deepEqual(both.files.map((f) => f.repositoryPath), [p1, p2]);
  assert.equal(both.files[0].words, sourceWords(`BOOK I\n\n${prose('alpha', 500)}`));
  assert.equal(both.files[1].words, sourceWords(`BOOK II\n\n${prose('beta', 600)}`));
  assert.equal(both.words, both.files[0].words + both.files[1].words);
  assert.match(both.cleanedText, /BOOK II/);
  assert.doesNotMatch(both.cleanedText, /Licence footer|START OF THE PROJECT/);
  assert.equal(loadAcquiredText(fx.root, 'T001', [p1]).sha256, sha(fx.vol1));
  assert.throws(() => loadAcquiredText(fx.root, 'T001', [`${ACQ}/inbox/T001/a/unverified.txt`]), /Not an eligible acquired source/);
  assert.throws(() => loadAcquiredText(fx.root, 'T001', []), /Select at least one/);

  const pkg = transformTextToEdition({
    id: 'work-t001', catalogueId: 'T001', title: 'Test Work', author: 'Author', category: 'Test', sourceNotes: '',
    sourceUrls: [], publication: 'candidate', editionId: null, status: 'candidate',
  }, both.text, {
    cleanedText: both.cleanedText, provenance: 'fixture',
  });
  assert.equal(stagedWords(pkg.content), both.words);
});

test('L.48 holds file missing or unreadable makes every row ineligible', (t) => {
  const missing = fixtureRoot({ holds: null });
  const broken = fixtureRoot({ holds: '{not json' });
  t.after(() => { rmSync(missing.root, { recursive: true, force: true }); rmSync(broken.root, { recursive: true, force: true }); });
  for (const fx of [missing, broken]) {
    const listing = listAcquiredSources(fx.root, 'T001');
    assert.notEqual(listing.holdsRead, 'ok');
    assert.ok(listing.files.every((f) => f.reason === 'holds-unreadable' && !f.eligible));
  }
});

test('L.48 identity and warnings: language, seven kinds, and a clean text raises none', () => {
  assert.equal(describeSourceText([prose('en', 400)]).language, 'English');
  const latin = 'Gloria in excelsis Deo et in terra pax hominibus qui non est ad nos sed cum ipso per quem ut enim de caelo quae ex Patre. '.repeat(20);
  const id = describeSourceText([latin, prose('en', 50)]);
  assert.equal(describeSourceText([latin]).language, 'Latin');
  assert.equal(id.parts.length, 2);
  assert.equal(id.words, id.parts[0].words + id.parts[1].words);

  const long = prose('body', 80);
  const kinds = (text: string) => findForeignMaterial([text]).map((w) => w.kind);
  assert.deepEqual(kinds(`Copyright (C) 2002 by A Publisher\n\n${long}`), ['copyright-notice']);
  assert.deepEqual(kinds(`This text is under a Creative Commons licence.\n\n${long}`), ['licence-text']);
  assert.deepEqual(kinds(`Digitized by Google\n\n${long}`), ['scanner-notice']);
  assert.deepEqual(kinds(`---\ntitle: x\n---\n\n${long}`), ['front-matter']);
  assert.deepEqual(kinds(`${long}\n\n1. file:///home/x/a.html`), ['link-list']);
  assert.deepEqual(kinds(`Medieval Sourcebook\n\n${long}`), ['site-navigation']);
  assert.deepEqual(kinds(`and so ${long.toLowerCase()}`), ['starts-mid-sentence']);
  assert.deepEqual(kinds(gutenberg('Clean Book', `PREFACE\n\n${long}\n\nAll rights reserved, London 1871.`)), []);
  const many = findForeignMaterial([long, `---\na: b\n---\n\n${long}`]);
  assert.deepEqual(many, [{ kind: 'front-matter', count: 1, firstLine: 1, file: 2 }]);
});

test('L.48 held text and held addresses are recognised however they arrive', (t) => {
  const fx = fixtureRoot();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  assert.equal(matchHeldText(fx.root, fx.heldText)?.heldPath, `${ACQ}/inbox/T002/a/held.txt`);
  const middle = fx.heldText.slice(Math.floor(fx.heldText.length * 0.35), Math.floor(fx.heldText.length * 0.65));
  assert.equal(matchHeldText(fx.root, middle)?.reason, 'copyrighted 2002 edition');
  assert.equal(matchHeldText(fx.root, fx.twin), null, 'a text that is also an eligible file is not refused');
  assert.equal(matchHeldText(fx.root, fx.good), null);
  for (const url of [
    'https://www.gutenberg.org/ebooks/5657.txt.utf-8',
    'https://www.gutenberg.org/cache/epub/5657/pg5657.txt',
    'https://www.gutenberg.org/files/5657/5657-0.txt',
    'https://www.gutenberg.org/files/5657/5657.txt',
  ]) assert.ok(heldAddress(fx.root, url), url);
  assert.equal(heldAddress(fx.root, 'https://www.gutenberg.org/cache/epub/111/pg111.txt'), null);
});

test('L.48 server: holds, identity confirmation and exact staged words', async (t) => {
  const fx = fixtureRoot();
  let fetched = 0;
  const fetchImpl = (async (url: string | URL) => {
    fetched++;
    const body = String(url).includes('111') ? fx.vol1 : fx.heldText;
    return new Response(body, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }) as typeof fetch;
  const studio = createAdminStudioServer({ repoRoot: fx.root, fetchImpl });
  await new Promise<void>((r) => studio.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(studio.address() as AddressInfo).port}`;
  t.after(async () => {
    await new Promise<void>((r) => studio.close(() => r()));
    rmSync(fx.root, { recursive: true, force: true });
  });
  const post = async (path: string, body: unknown) => {
    const res = await fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };

  const acquired = await fetch(`${base}/api/acquired?catalogueId=T001`).then((r) => r.json());
  assert.equal(acquired.files.length, 6);
  assert.deepEqual(acquired.recordedAddresses.map((a: { usable: boolean }) => a.usable), [true, true, false]);
  const heldListing = await fetch(`${base}/api/acquired?catalogueId=T002`).then((r) => r.json());
  assert.equal(heldListing.workHold, 'copyrighted 2002 edition');
  assert.deepEqual(heldListing.recordedAddresses, []);

  assert.equal((await post('/api/fetch-pd', { url: 'https://www.gutenberg.org/cache/epub/111/pg111.txt' })).status, 400);
  assert.equal((await post('/api/fetch-pd', { catalogueId: 'T002', url: 'https://www.gutenberg.org/cache/epub/111/pg111.txt' })).status, 409);
  assert.equal((await post('/api/fetch-pd', { catalogueId: 'T001', url: 'https://www.gutenberg.org/files/5657/5657-0.txt' })).status, 409);
  assert.equal(fetched, 0, 'a held address is refused before anything is fetched');
  const ok = await post('/api/fetch-pd', { catalogueId: 'T001', url: 'https://www.gutenberg.org/cache/epub/111/pg111.txt' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.identity.language, 'English');
  assert.deepEqual(ok.body.warnings, []);

  assert.equal((await post('/api/load-acquired', { catalogueId: 'T002', repositoryPaths: [`${ACQ}/inbox/T002/a/held.txt`] })).status, 409);
  const p1 = `${ACQ}/inbox/T001/a/vol1.txt`;
  const p2 = `${ACQ}/inbox/T001/a/vol2.txt`;
  const loaded = await post('/api/load-acquired', { catalogueId: 'T001', repositoryPaths: [p1, p2] });
  assert.equal(loaded.status, 200);
  assert.equal(loaded.body.identity.parts.length, 2);
  assert.equal(loaded.body.parts, undefined);

  assert.equal((await post('/api/ingest', { workId: 'work-t002', rawText: fx.good, dryRun: true })).status, 409);
  const pasted = await post('/api/ingest', { workId: 'work-t001', rawText: fx.heldText, dryRun: true });
  assert.equal(pasted.status, 409);
  assert.match(pasted.body.error, /held file/);

  const stage = { workId: 'work-t001', acquired: { repositoryPaths: [p1, p2] }, provenance: 'fixture' };
  const unconfirmed = await post('/api/ingest', stage);
  assert.equal(unconfirmed.status, 400);
  assert.match(unconfirmed.body.error, /Confirm the text identity/);
  const warned = await post('/api/ingest', { workId: 'work-t001', rawText: `---\na: b\n---\n\n${fx.good}`, provenance: 'fixture', identityConfirmed: true });
  assert.equal(warned.status, 400);
  assert.match(warned.body.error, /Acknowledge the warnings/);
  const staged = await post('/api/ingest', { ...stage, identityConfirmed: true });
  assert.equal(staged.status, 200);
  assert.equal(staged.body.stagedWords, staged.body.words);
  assert.equal(staged.body.acquiredFiles.length, 2);
  const review = JSON.parse(readFileSync(staged.body.written.reviewPath, 'utf8'));
  assert.equal(review.stagedWords, staged.body.words);
  assert.equal(review.sourceUrl, null);
  assert.deepEqual(review.acquiredFiles.map((f: { repositoryPath: string }) => f.repositoryPath), [p1, p2]);
});

// ---------------------------------------------------------------------------
// L.52 — scan cleaning (rules R1 to R6, ledger, three checks), the cleaning
// record in the Studio, and the register's rights and completeness sentences.
// ---------------------------------------------------------------------------
const CLEANING_PY = String.raw`
import json, sys
sys.path.insert(0, sys.argv[1])
import triple_ingest as T
body = lambda tag, n: ' '.join(f'{tag}{i}' for i in range(n))
page = lambda no, head, tag: [str(no), '', head, '', body(tag, 120)] + [body(tag + 'x', 12)] * 16 + ['']
scan = ['Title Page', '', 'This is a digital  copy of a book that was preserved', 'for generations on library shelves', 'at http : //books . google . com/', '', 'ADVENT.', '', body('a', 200), '']
for k in range(6):
    scan += ['Digitized by VjOOQIC', ''] + page(10 + k, 'ADVENT.', 'p%d' % k)
scan += ['XIV', '', 'Ibid.', '', '1887', '', body('z', 50)]
raw = '\n'.join(scan).encode()
plan = T.plan_cleaning(raw, 'T900', 'scan.txt')
out = {'scan': plan['rules'], 'headings': plan['headings'], 'words': plan['words']}
reading, to_source = T.reading_text(raw.decode(), plan)
out['lengthKept'] = len(reading) == len(raw.decode())
out['leftovers'] = [l for l in reading.split('\n') if l.strip() in ('Digitized by VjOOQIC', '11', '12')]
out['keptLines'] = [l.strip() for l in reading.split('\n') if l.strip() in ('XIV', 'Ibid.', '1887', 'Title Page')]
out['firstHeadingKept'] = reading.split('\n')[6] == 'ADVENT.'
out['untouched'] = T.plan_cleaning(('Chapter I\n\n' + body('q', 300) + '\n\n12\n\n' + body('r', 30)).encode(), 'T901', 'plain.txt') is None
rac = ['library plate', 'scrambled cover', '', 'THE RACCOLTA', '', body('r', 80), '', 'Letchworth: At the Arden Press', '', '* . ^']
out['raccolta'] = T.plan_cleaning('\n'.join(rac).encode(), 'T902', T.RACCOLTA_FILE)['rules']
asc = ['THE ASCENT', '', 'Prologue', '', 'way to the divine light of the perfect union', '', body('s', 40)]
ap = T.plan_cleaning('\n'.join(asc).encode(), T.ASCENT_WORK, T.ASCENT_FILE)
text, back = T.reading_text('\n'.join(asc), ap)
paras = [p for p in text.split('\n\n') if p.strip()]
out['ascent'] = {'second': paras[1], 'afterPrologue': ' '.join(paras[paras.index('Prologue') + 1].split())[:77],
  'beforePrologue': paras[paras.index('Prologue') - 1].split('\n')[-1], 'rules': ap['rules'],
  'insertMapsToPrologueLine': back(text.index('Argument')) == '\n'.join(asc).index('Prologue')}
try:
    T.plan_cleaning('\n'.join(asc[:2] + asc[4:]).encode(), T.ASCENT_WORK, T.ASCENT_FILE); out['missingPrologue'] = 'no error'
except ValueError as e: out['missingPrologue'] = str(e)
bad = dict(plan); bad_ledger = list(plan['ledger']); bad_ledger[0] = (bad_ledger[0][0], bad_ledger[0][1], 'tampered')
cleaned = [l for i, l in enumerate(raw.decode().split('\n')) if i not in plan['removed']]
out['tamperCaught'] = '\n'.join(T.restore_lines(cleaned, bad_ledger)).encode() != raw
print(json.dumps(out))
`;

test('L.52 cleaning rules: notices, page numbers and repeated headings go to the ledger; nothing else is touched', (t) => {
  const run = spawnSync('python3', ['-I', '-c', CLEANING_PY, resolve(REPO_ROOT, 'scripts/library')], { encoding: 'utf8' });
  if (run.error) { t.skip('python3 is not available'); return; }
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout);
  assert.deepEqual(out.scan.R1, { lines: 3, words: 24 });
  assert.deepEqual(out.scan.R2, { lines: 6, words: 18 });
  assert.deepEqual(out.scan.R3, { lines: 6, words: 6 });
  // Six page headings follow a removed page number; the one before them (kept, not a candidate) is not counted,
  // so the first candidate stays and the five after it go.
  assert.deepEqual(out.scan.R4, { lines: 5, words: 5 });
  assert.deepEqual(out.headings, { 'ADVENT.': 5 });
  assert.equal(out.lengthKept, true);
  assert.deepEqual(out.leftovers, []);
  assert.deepEqual(out.keptLines, ['Title Page', 'XIV', 'Ibid.', '1887']);
  assert.equal(out.firstHeadingKept, true);
  assert.equal(out.untouched, true);
  assert.deepEqual(out.raccolta, { R5: { lines: 3, words: 7 } });
  assert.equal(out.ascent.second, 'Argument');
  assert.equal(out.ascent.afterPrologue, 'The dark night, through which the soul passes, on its way to the divine light');
  assert.equal(out.ascent.beforePrologue, 'Threw all my cares away.');
  assert.equal(out.ascent.insertMapsToPrologueLine, true);
  assert.match(out.missingPrologue, /R6/);
  assert.equal(out.tamperCaught, true);
});

test('L.52 Studio reads the cleaning record of a package and says the new status sentence', (t) => {
  const fx = fixtureRoot();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  const dir = resolve(fx.root, ACQ, 'processed/T001/snapshots/abc');
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, 'manifest.json'), JSON.stringify({
    catalogueId: 'T001', updatedAt: '2026-12-24T17:00:00Z', sqlite: { sha256: 'abc' }, archive: { rawSha256: 'abc' }, counts: {},
    cleaning: { filesCleaned: 1, rules: { R4: { lines: 196, words: 196 }, R2: { lines: 9, words: 27 }, R9: { lines: 1, words: 1 } },
      removedHeadings: [{ text: 'ADVENT.', count: 196 }, { text: 7 }] },
  }));
  const state = loadIngestionState(fx.root);
  assert.deepEqual(state.byCatalogueId.T001.package?.cleaning, {
    filesCleaned: 1,
    rules: [
      { rule: 'R2', label: 'scanner notice lines', lines: 9, words: 27 },
      { rule: 'R4', label: 'repeated page headings', lines: 196, words: 196 },
    ],
    removedHeadings: [{ text: 'ADVENT.', count: 196 }],
  });
  const page = readFileSync(resolve(REPO_ROOT, 'tools/pd-ingestor/index.html'), 'utf8');
  assert.equal(page.split('Ready. The full text is staged privately; selling is switched on per edition in the store.').length, 3);
  assert.doesNotMatch(page, /require completeness and rights review/);
  assert.match(page, /Removed repeated headings/);
});

test('L.52 register: every blanket rights and completeness line is replaced by what is on record', () => {
  const register = JSON.parse(readFileSync(resolve(REPO_ROOT, ACQ, 'triple-source-register.json'), 'utf8'));
  const rows = new Map<string, { rights: string; sourceCompleteness: string }>(register.works.map((w: { catalogueId: string }) => [w.catalogueId, w]));
  for (const [id, row] of rows) {
    assert.doesNotMatch(row.rights, /No complete rights clearance recorded/, id);
    assert.doesNotMatch(row.sourceCompleteness ?? '', /not yet verified|separately unverified/, id);
  }
  const allowed = /^(Public domain in the United States \(Project Gutenberg record, checked 23 Dec 2026\)\.|Public domain: edition published .+\.|Licensed CC BY 4\.0: credit Andrew McAlorum\.|Held: .+\.)$/;
  const changed = ['C004', 'C005', ...Array.from({ length: 15 }, (_, i) => `C${String(i + 6).padStart(3, '0')}`),
    ...Array.from({ length: 9 }, (_, i) => `C0${i + 23}`), 'C036', 'C043', 'C046', 'C047', 'C048', 'C050', 'C051', 'C052', 'C053', 'C054', 'C055', 'C064', 'C065', 'C066', 'C067', 'C068'];
  assert.equal(changed.length, 42);
  for (const id of changed) assert.match(rows.get(id)!.rights, allowed, id);
  for (const id of ['C043', 'C050', 'C064', 'C065', 'C067']) assert.match(rows.get(id)!.rights, /^Held: /, id);
  assert.equal([...rows.values()].filter((r) => r.rights.startsWith('Held: ')).length, 5);
  assert.equal(rows.get('C052')!.rights, 'Licensed CC BY 4.0: credit Andrew McAlorum.');
  assert.equal(rows.get('C013')!.rights, 'Public domain: edition published 1885.');
  assert.equal(rows.get('C005')!.sourceCompleteness, 'Complete: whole Project Gutenberg text, 2 files, 475,116 words, checked against the catalogue entry 24 Dec 2026.');
  assert.equal(rows.get('C003')!.sourceCompleteness, 'Complete: all four Gospels, compared with the 1841 Oxford volumes 24 Dec 2026.');
  assert.equal(rows.get('C002')!.sourceCompleteness, 'Not yet compared with a dated edition.');
  assert.equal([...rows.values()].filter((r) => /^Complete: whole Project Gutenberg text, \d files?, [\d,]+ words, /.test(r.sourceCompleteness ?? '')).length, 23);
});
