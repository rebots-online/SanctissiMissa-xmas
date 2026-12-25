import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';

import {
  TRACKER_DIR, TRACKER_FIELDS, WORKBOOK_PATH, applyWorkbookDifferences, createEmbedder, createRunQueue, diffWorkbook, editTrackerField,
  exportWorkbook, loadTracker, nextAction, readTrackerRecord, readWorkbook, runWork, withTrackerRecord,
} from '../tools/pd-ingestor/lib.mjs';
import { createAdminStudioServer } from '../tools/pd-ingestor/server.mjs';
import type { Embedder, StartProgram, TrackerEdit, TrackerError } from '../tools/pd-ingestor/lib.mjs';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const LIB = resolve(REPO_ROOT, 'tools/pd-ingestor/lib.mjs');
const scratch: string[] = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** The files the tracker reads, without the 68 works' packages. */
function scratchRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'books-tracker-'));
  scratch.push(root);
  for (const path of [
    WORKBOOK_PATH, TRACKER_DIR, 'content/library/catalogue.seed.json', 'services/bookstore/data/catalog.json',
    'services/bookstore/acquisition/triple-source-register.json', 'content/library/editions.json',
  ]) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    cpSync(join(REPO_ROOT, path), join(root, path), { recursive: true });
  }
  return root;
}

const edit = (over: Partial<TrackerEdit>): TrackerEdit =>
  ({ catalogueId: 'C017', scope: 'operator', field: 'editionNotes', was: '', value: 'x', ...over });
const refusal = (status: number, message: string) => (err: unknown) => {
  assert.equal((err as TrackerError).status, status);
  assert.equal((err as TrackerError).message, message);
  return true;
};

test('there is a record per work, and a value taken from the workbook is the workbook\'s own', () => {
  const ids = readdirSync(join(REPO_ROOT, TRACKER_DIR)).filter((f) => f.endsWith('.json'));
  assert.equal(ids.length, 68);
  for (const d of diffWorkbook(REPO_ROOT).differences) { // only cells edited since may differ
    const record = readTrackerRecord(REPO_ROOT, d.catalogueId);
    const entries = d.scope === 'sources' ? record.sources[String(d.sourceNumber)] : record[d.scope];
    assert.equal(entries?.[d.field]?.by, 'studio', `${d.catalogueId} ${d.field}`);
  }
});

test('the tracker loads every work with its live facts and the workbook counters', () => {
  const tracker = loadTracker(REPO_ROOT);
  assert.equal(tracker.works.length, 68);
  assert.equal(tracker.counters.works, 68);
  assert.equal(tracker.workbook.present, true);
  for (const work of tracker.works) {
    assert.ok(work.live.source && work.live.fetched && work.live.rightsOnRecord, work.catalogueId);
    assert.ok(work.sourceRows.length > 0, work.catalogueId);
  }
});

test('an untouched export returns every part of the workbook byte for byte', () => {
  const root = scratchRepo();
  const { differences } = diffWorkbook(root);
  applyWorkbookDifferences(root, differences); // the operator may have edited records since adoption
  const before = readWorkbook(readFileSync(join(root, WORKBOOK_PATH)));
  const { bytes, notInWorkbook } = exportWorkbook(root);
  const result = readWorkbook(bytes);
  assert.deepEqual(notInWorkbook, []);
  assert.equal(result.entries.length, 20);
  result.entries.forEach((entry, i) => {
    assert.equal(entry.name, before.entries[i].name);
    assert.ok(Buffer.from(entry.data).equals(Buffer.from(before.entries[i].data)), entry.name);
  });
});

test('edits on all three sheets change exactly those cells and come back with no difference', () => {
  const root = scratchRepo();
  applyWorkbookDifferences(root, diffWorkbook(root).differences);
  const stored = (id: string, scope: 'operator' | 'package', field: string) =>
    readTrackerRecord(root, id)[scope][field]?.value ?? '';
  const awkward = 'line one\nline two & <b>"quoted"</b> $& $1 Λόγος 聖';
  editTrackerField(root, edit({ value: awkward, was: stored('C017', 'operator', 'editionNotes') }));
  editTrackerField(root, edit({ field: 'contentStatus', was: stored('C017', 'operator', 'contentStatus'), value: 'Complete verified' }));
  editTrackerField(root, edit({ catalogueId: 'C002', field: 'description', was: stored('C002', 'operator', 'description'), value: '' }));
  editTrackerField(root, edit({ catalogueId: 'C001', scope: 'sources', sourceNumber: 1, field: 'verificationDate', value: '2026-12-24' }));
  editTrackerField(root, edit({
    catalogueId: 'C002', scope: 'package', field: 'liveDelivery', was: stored('C002', 'package', 'liveDelivery'), value: 'Checked',
  }));

  const before = readWorkbook(readFileSync(join(root, WORKBOOK_PATH)));
  const { bytes } = exportWorkbook(root);
  const result = readWorkbook(bytes);
  const changed: string[] = [];
  for (const [name, sheet] of Object.entries(result.sheets)) {
    const old = before.sheets[name].cells;
    for (const ref of new Set([...Object.keys(old), ...Object.keys(sheet.cells)])) {
      assert.equal(sheet.cells[ref]?.formula ?? null, old[ref]?.formula ?? null, `${name}!${ref} formula`);
      if ((sheet.cells[ref]?.value ?? '') !== (old[ref]?.value ?? '')) changed.push(`${name}!${ref}`);
    }
  }
  assert.deepEqual(changed.sort(), ['Catalogue!D10', 'Catalogue!G5', 'Catalogue!P25', 'Catalogue!Q25', 'Packages!S8', 'Sources!L8']);
  assert.equal(result.sheets.Catalogue.cells.P25.value, awkward);
  assert.deepEqual(diffWorkbook(root, bytes).differences, []);
});

test('importing lists differences, refuses bad values and never overrides a newer edit', () => {
  const root = scratchRepo();
  applyWorkbookDifferences(root, diffWorkbook(root).differences);
  editTrackerField(root, edit({ was: readTrackerRecord(root, 'C017').operator.editionNotes?.value ?? '', value: 'from the page' }));
  const { differences } = diffWorkbook(root);
  assert.equal(differences.length, 1);
  assert.equal(differences[0].tracker, 'from the page');
  editTrackerField(root, edit({ was: 'from the page', value: 'newer' }));
  const { applied, conflicts } = applyWorkbookDifferences(root, differences);
  assert.equal(applied, 0);
  assert.equal(conflicts[0].current?.value, 'newer');
  assert.throws(() => diffWorkbook(root, Buffer.from('not a workbook')), refusal(400, 'This is not the books register workbook'));
  rmSync(join(root, WORKBOOK_PATH));
  assert.throws(() => exportWorkbook(root), refusal(404, `The workbook is not at ${WORKBOOK_PATH}`));
  assert.equal(loadTracker(root).workbook.present, false);
});

test('an edit is refused with the reason, or as a conflict that changes nothing', () => {
  const root = scratchRepo();
  const attempt = (over: Partial<TrackerEdit>) => () => editTrackerField(root, edit(over));
  assert.throws(attempt({ catalogueId: 'C999' }), refusal(400, 'Unknown work C999'));
  assert.throws(attempt({ catalogueId: '../C017' }), refusal(400, 'Unknown work ../C017'));
  assert.throws(attempt({ field: 'title' }), refusal(400, 'Unknown field title'));
  assert.throws(attempt({ field: 'constructor' }), refusal(400, 'Unknown field constructor'));
  assert.throws(attempt({ field: 'publicationDecision', value: 'Yes' }), refusal(400, '"Yes" is not one of: Hold, Approved'));
  assert.throws(attempt({ scope: 'sources', sourceNumber: 1, field: 'verificationDate', value: '2026-02-30' }), refusal(400, 'Use a date as YYYY-MM-DD'));
  assert.throws(attempt({ value: 'x'.repeat(2001) }), refusal(400, 'At most 2000 characters'));
  const before = readFileSync(join(root, TRACKER_DIR, 'C017.json'), 'utf8');
  assert.throws(attempt({ field: 'contentStatus', was: 'Preparing', value: 'Source acquired' }), refusal(409, 'Changed since you loaded it'));
  assert.equal(readFileSync(join(root, TRACKER_DIR, 'C017.json'), 'utf8'), before);
  assert.equal(existsSync(join(root, TRACKER_DIR, 'C017.lock')), false);
});

test('Next action follows the workbook formula through all seven sentences', () => {
  const s: Record<string, string> = {};
  const expectThen = (sentence: string, more: Record<string, string>) => {
    assert.equal(nextAction(s), sentence);
    Object.assign(s, more);
  };
  expectThen('Complete text / rights review', { contentStatus: 'Complete verified' });
  expectThen('Complete text / rights review', { rightsStatus: 'Cleared' });
  expectThen('Record rights evidence / territories', { rightsDocumentationUrl: 'u', clearedTerritories: 'CA' });
  expectThen('Archive source', { otherArchiveUrl: 'u' });
  expectThen('Record live index', { liveIndexReference: 'i' });
  expectThen('Verify shared-host delivery', { sharedHostDownloadUrl: 'u', downloadVerification: 'Verified' });
  expectThen('Woo listing / operator approval', { publicationDecision: 'Approved', wooCommerceListingId: '1' });
  assert.equal(nextAction(s), 'Ready for release review');
});

const python = (root: string, code: string) => ['-c',
  `import sys; sys.path.insert(0, ${JSON.stringify(join(REPO_ROOT, 'scripts/library'))}); sys.dont_write_bytecode = True\n`
  + `from tracker_record import WorkClaim, with_record\nD = ${JSON.stringify(join(root, TRACKER_DIR))}\n${code}`];
function runPython(root: string, code: string): string {
  const run = spawnSync('python3', python(root, code), { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout;
}

test('Studio and pipeline write one record at the same time without losing a write', async () => {
  const root = scratchRepo();
  const start = readTrackerRecord(root, 'C017').revision;
  const pythonCode = 'def m(r):\n    p = r["pipeline"]["progress"] or {"done": 0}\n    r["pipeline"]["progress"] = {"done": p["done"] + 1, "total": 200, "at": "x"}\n'
    + 'for _ in range(100): with_record(D, "C017", m, "test")';
  const nodeCode = `const { withTrackerRecord } = await import(${JSON.stringify(LIB)});
    for (let i = 0; i < 100; i++) withTrackerRecord(${JSON.stringify(root)}, 'C017', (r) => { r.package.n = (r.package.n ?? 0) + 1; }, 'test');`;
  const finished = [
    spawn('python3', python(root, pythonCode)), spawn('python3', python(root, pythonCode)),
    spawn(process.execPath, ['--input-type=module', '-e', nodeCode]), spawn(process.execPath, ['--input-type=module', '-e', nodeCode]),
  ].map((child) => new Promise((done) => child.on('exit', done)));
  assert.deepEqual(await Promise.all(finished), [0, 0, 0, 0]);
  const record = readTrackerRecord(root, 'C017');
  assert.equal(record.pipeline.progress?.done, 200);
  assert.equal(record.package.n as unknown, 200);
  assert.equal(record.revision, start + 400);
  assert.deepEqual(readdirSync(join(root, TRACKER_DIR)).filter((f) => !f.endsWith('.json')), []);
});

test('both writers lay a new record out the same way, and an abandoned lock is cleared', () => {
  const root = scratchRepo();
  const file = join(root, TRACKER_DIR, 'C017.json');
  rmSync(file);
  withTrackerRecord(root, 'C017', () => true, 'test');
  const fromNode = readFileSync(file, 'utf8');
  rmSync(file);
  const lock = join(root, TRACKER_DIR, 'C017.lock');
  writeFileSync(lock, '{}');
  utimesSync(lock, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
  runPython(root, 'with_record(D, "C017", lambda r: True, "test")');
  assert.equal(readFileSync(file, 'utf8'), fromNode);
  assert.equal(existsSync(lock), false);
});

test('a live claim is left alone; an old one, or --take-over, is not; the operator part never changes', () => {
  const root = scratchRepo();
  const operator = readTrackerRecord(root, 'C017').operator;
  const claimBy = (minutesAgo: number) => withTrackerRecord(root, 'C017', (r) => {
    const at = new Date(Date.now() - minutesAgo * 60_000).toISOString().replace(/\.\d{3}Z/, 'Z');
    r.pipeline.claim = { phase: 'embed', host: 'other-machine', pid: 1, since: at, beat: at };
    r.pipeline.progress = { done: 3, total: 9, at };
  }, 'test');
  claimBy(1);
  assert.deepEqual({ ...loadTracker(root).works.find((w) => w.catalogueId === 'C017')?.working, since: '' },
    { phase: 'embed', host: 'other-machine', since: '', done: 3, total: 9 });
  assert.match(runPython(root, 'print(WorkClaim(D, "C017", "stage").start())'),
    /^C017 is being worked on by other-machine \(embed, since [^)]+\); skipped\nFalse\n$/);
  assert.equal(readTrackerRecord(root, 'C017').pipeline.claim?.host, 'other-machine');
  assert.equal(runPython(root, 'print(WorkClaim(D, "C017", "stage", take_over=True).start())'), 'True\n');
  claimBy(31);
  assert.equal(loadTracker(root).works.find((w) => w.catalogueId === 'C017')?.working, null);
  runPython(root, 'c = WorkClaim(D, "C017", "embed")\nassert c.start()\nc.beat(5, 9, force=True)\nc.finish("embedded", {"embeddings": 9}, "abc")');
  const { pipeline, operator: afterwards } = readTrackerRecord(root, 'C017');
  assert.equal(pipeline.claim, null);
  assert.equal(pipeline.progress, null);
  assert.equal(pipeline.lastRun?.outcome, 'embedded');
  assert.deepEqual(pipeline.lastRun?.counts, { embeddings: 9 });
  assert.deepEqual(afterwards, operator);
});

test('a tracker that cannot be written does not stop the pipeline', () => {
  const root = scratchRepo();
  writeFileSync(join(root, 'blocked'), '');
  const out = runPython(root, 'c = WorkClaim(D + "/../../../../blocked/t", "C017", "stage")\nprint(c.start())\nc.finish("built")');
  assert.match(out, /C017 tracker not updated: /);
  assert.match(out, /^True$/m);
});

test('the field table covers the closed set of the design', () => {
  assert.deepEqual(Object.values(TRACKER_FIELDS).map(({ fields }) => Object.keys(fields).length), [15, 3, 5]);
});

async function studio(t: { after: (fn: () => unknown) => void }, root: string, opts = {}) {
  const server = createAdminStudioServer({ repoRoot: root, ...opts });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => server.close(done)));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    base,
    post: (path: string, body: unknown) => fetch(base + path, {
      method: 'POST', body: body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, body: await r.json() })),
  };
}

test('the Studio serves, edits, exports and imports the tracker', async (t) => {
  const root = scratchRepo();
  applyWorkbookDifferences(root, diffWorkbook(root).differences);
  const { base, post } = await studio(t, root);
  const tracker = await fetch(`${base}/api/tracker`).then((r) => r.json());
  assert.deepEqual(tracker.counters, { works: 68, existingSelections: 5, completeVerified: 0, publicationApproved: 0 });
  assert.equal(tracker.works.find((w: { catalogueId: string }) => w.catalogueId === 'C043').behind.value, 'Source acquired');

  const change = edit({ field: 'publicationDecision', was: 'Hold', value: 'Approved' });
  const saved = await post('/api/tracker/edit', change);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.counters.publicationApproved, 1);
  const second = await post('/api/tracker/edit', change);
  assert.equal(second.status, 409);
  assert.equal(second.body.current.value, 'Approved');
  assert.equal((await post('/api/tracker/edit', edit({ catalogueId: 'C999' }))).body.error, 'Unknown work C999');

  const file = await fetch(`${base}/api/tracker/export.xlsx`);
  assert.match(file.headers.get('content-disposition') ?? '', /SanctissiMissa-Content-Acquisition-and-Archive-Register\.xlsx/);
  const bytes = new Uint8Array(await file.arrayBuffer());
  assert.deepEqual((await post('/api/tracker/import/preview', bytes)).body.differences, []);
  const { differences } = (await post('/api/tracker/import/preview', new Uint8Array())).body; // the committed workbook
  assert.equal(differences.length, 1);
  assert.deepEqual((await post('/api/tracker/import/apply', { differences })).body, { applied: 1, conflicts: [] });
  assert.equal(readTrackerRecord(root, 'C017').operator.publicationDecision.value, 'Hold');
  const large = await fetch(`${base}/api/tracker/import/preview`, { method: 'POST', body: new Uint8Array(5 * 1024 * 1024 + 1) })
    .then((r) => r.status, () => 400); // the server may close the connection before the upload ends
  assert.equal(large, 400);
});

test('Fetch and Stage leave their mark on the book, a dry run does not', async (t) => {
  const root = scratchRepo();
  cpSync(join(REPO_ROOT, 'content/library/editions.json'), join(root, 'content/library/editions.json'));
  const before = readTrackerRecord(root, 'C005');
  let works = true;
  const text = '*** START OF THE PROJECT GUTENBERG EBOOK X ***\nA text.\n*** END OF THE PROJECT GUTENBERG EBOOK X ***\n';
  const { post } = await studio(t, root, {
    fetchImpl: (async () => new Response(works ? text : null, {
      status: works ? 200 : 404, headers: { 'content-type': 'text/plain' },
    })) as typeof fetch,
  });
  const url = 'https://www.gutenberg.org/cache/epub/1/pg1.txt';
  await post('/api/fetch-pd', { url });
  assert.deepEqual(readTrackerRecord(root, 'C005'), before);
  await post('/api/fetch-pd', { url, catalogueId: 'C005' });
  let { lastFetch } = readTrackerRecord(root, 'C005').studio;
  assert.deepEqual({ ...lastFetch, at: '' }, {
    at: '', outcome: 'fetched', sourceUrl: url, resolvedUrl: url, bytes: text.length, error: null,
    sha256: createHash('sha256').update(text).digest('hex'),
  });
  works = false;
  assert.equal((await post('/api/fetch-pd', { url, catalogueId: 'C005' })).status, 400);
  ({ lastFetch } = readTrackerRecord(root, 'C005').studio);
  assert.equal(lastFetch?.outcome, 'failed');
  assert.match(lastFetch?.error ?? '', /HTTP 404/);

  const staging = {
    workId: 'work-c005', provenance: 'test', identityConfirmed: true, language: 'en',
    rawText: 'BOOK I\n\nGlorious things are spoken of thee, O City of God.',
  };
  const revision = readTrackerRecord(root, 'C005').revision;
  assert.equal((await post('/api/ingest', { ...staging, dryRun: true })).status, 200);
  assert.equal(readTrackerRecord(root, 'C005').revision, revision);
  const staged = await post('/api/ingest', { ...staging, dryRun: false });
  assert.equal(staged.status, 200, JSON.stringify(staged.body));
  const { working, lastStage } = readTrackerRecord(root, 'C005').studio;
  assert.equal(working, null);
  assert.equal(lastStage?.outcome, 'staged');
  assert.equal(lastStage?.packageSha256, staged.body.sha256);
  assert.equal(lastStage?.bytes, staged.body.byteLength);
  assert.equal(lastStage?.blocks, staged.body.blocksCount);
  assert.equal(lastStage?.embeddings, 0);

  const failing = await post('/api/ingest', { ...staging, dryRun: false, generateEmbeddings: true });
  assert.equal(failing.status, 400);
  const after = readTrackerRecord(root, 'C005');
  assert.equal(after.studio.working, null);
  assert.equal(after.studio.lastStage?.outcome, 'failed');
  assert.equal(after.studio.lastStage?.error, failing.body.error);
  assert.deepEqual(after.operator, before.operator);

  rmSync(join(root, TRACKER_DIR), { recursive: true });
  writeFileSync(join(root, TRACKER_DIR), '');
  works = true;
  const noted = await post('/api/fetch-pd', { url, catalogueId: 'C005' });
  assert.equal(noted.status, 200);
  assert.match(noted.body.trackerNote, /^C005 tracker not updated: /);
});

// One click (ARCHITECTURE L.53.10). The pipeline and the embedding server are stand-ins.
const ACQUISITION = 'services/bookstore/acquisition';
const TEXT = `CHAPTER I.\n\n${'It is good to pray and to give thanks at all times.\n\n'.repeat(12)}`;
const shaOf = (text: string) => createHash('sha256').update(text).digest('hex');

interface Source { text?: string; sha256?: string; verified?: boolean; language?: string; retrievedUrl?: string }
/** A repository whose named works each have these register sources. */
function runRepo(works: Record<string, Source[]>, held: string[] = []): string {
  const root = scratchRepo();
  const register = join(root, ACQUISITION, 'triple-source-register.json');
  const value = JSON.parse(readFileSync(register, 'utf8'));
  writeFileSync(join(root, ACQUISITION, 'source-holds.json'), JSON.stringify({
    schemaVersion: 1,
    holds: held.map((catalogueId) => ({ catalogueId, repositoryPath: null, reason: 'wrong edition', recordedAt: '2026-12-24', evidence: 'test' })),
  }));
  for (const [id, sources] of Object.entries(works)) {
    const row = value.works.find((w: { catalogueId: string }) => w.catalogueId === id);
    row.sources = sources.map((source, i) => {
      const repositoryPath = `${ACQUISITION}/inbox/${id}/text-${i}.txt`;
      if (source.text !== undefined) {
        mkdirSync(dirname(join(root, repositoryPath)), { recursive: true });
        writeFileSync(join(root, repositoryPath), source.text);
      }
      const url = source.retrievedUrl ?? `https://www.gutenberg.org/files/${id.slice(1)}${i}/text.txt`;
      return {
        ...(source.verified === undefined ? {} : { verified: source.verified }), repositoryPath, sha256: source.sha256 ?? shaOf(source.text ?? ''),
        bytes: (source.text ?? '').length, sourceUrl: url, retrievedUrl: url, language: source.language ?? 'en',
      };
    });
  }
  writeFileSync(register, JSON.stringify(value));
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'assets/missal.db'), '');
  return root;
}

/** Stands in for triple_ingest.py: notes each phase, and leaves what the real phases leave. */
function pipeline(root: string, answers: Record<string, string> = {}): { start: StartProgram; calls: string[] } {
  const calls: string[] = [];
  const start: StartProgram = (_command, args, options) => {
    const id = args[args.indexOf('--ids') + 1];
    const phase = args[args.indexOf('--phase') + 1];
    calls.push(`${id} ${phase}`);
    const dir = join(root, ACQUISITION, 'processed', id);
    const { works } = JSON.parse(readFileSync(join(root, ACQUISITION, 'triple-source-register.json'), 'utf8'));
    const { sources } = works.find((w: { catalogueId: string }) => w.catalogueId === id);
    const manifest = (embeddings: number) => JSON.stringify({
      schema: 1, catalogueId: id, updatedAt: '2026-12-24T12:00:00Z', processing: 'complete', sources,
      counts: { passages: 3, embedding_inputs: 3, embeddings }, sqlite: { sha256: 'a'.repeat(64), bytes: 1 }, archive: { rawSha256: 'a'.repeat(64) },
    });
    if (!answers[phase]) {
      if (phase === 'stage') {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'book.sqlite'), '');
        writeFileSync(join(dir, 'manifest.json'), manifest(0));
      }
      if (phase === 'snapshot') {
        mkdirSync(join(dir, 'snapshots', 'a'.repeat(64)), { recursive: true });
        writeFileSync(join(dir, 'snapshots', 'a'.repeat(64), 'manifest.json'), manifest(3));
      }
    }
    return spawn(process.execPath, ['-e', answers[phase] ?? ''], options);
  };
  return { start, calls };
}
const embedder: Embedder = {
  ready: async () => ({ endpoint: 'http://127.0.0.1:9/v1/embeddings', receipt: '/nowhere/receipt.json' }),
  close: async () => {},
};
const stepsOf = (root: string, id: string, active?: Set<string>) =>
  Object.fromEntries(loadTracker(root, active).works.find((w) => w.catalogueId === id)!.steps.map((s) => [s.step, s]));
const until = async (met: () => boolean) => {
  for (let i = 0; !met(); i++) {
    assert.ok(i < 500, 'waited too long');
    await new Promise((next) => { setTimeout(next, 10); });
  }
};

test('one run takes a book from Fetched to Staged, and a second run has nothing left to do', async () => {
  const root = runRepo({ C017: [{ text: TEXT }] });
  const { operator, sources } = readTrackerRecord(root, 'C017');
  const { start, calls } = pipeline(root);
  assert.equal(stepsOf(root, 'C017').built.state, 'to do');
  assert.deepEqual(await runWork(root, 'C017', { start, embedder }), { state: 'done' });
  assert.deepEqual(calls, ['C017 restore', 'C017 stage', 'C017 embed', 'C017 snapshot']); // built once
  const steps = stepsOf(root, 'C017');
  for (const step of ['row', 'fetched', 'built', 'embedded', 'staged']) assert.equal(steps[step].state, 'done', step);
  assert.deepEqual([steps.yours.state, steps.yours.done, steps.yours.total], ['to do', 0, 6]);
  const after = readTrackerRecord(root, 'C017');
  assert.deepEqual([after.operator, after.sources, after.studio.run], [operator, sources, null]);
  const { editionId, packageSha256 } = after.studio.lastStage!;
  const outbox = join(root, ACQUISITION, 'outbox', editionId!, packageSha256!);
  const review = JSON.parse(readFileSync(join(outbox, 'review.json'), 'utf8'));
  assert.equal(review.identityConfirmed, false);
  assert.equal(review.startedBy, 'one-click run');
  await runWork(root, 'C017', { start, embedder });
  assert.equal(calls.length, 4);
});

test('a run stops at the step that fails, says why, and the next run carries on from there', async () => {
  const cases: [string, Record<string, string>, string, string][] = [
    ['restore', { restore: 'console.error("zstd not found; refusing to restore");process.exit(2)' }, 'built', 'zstd not installed'],
    ['stage', { stage: 'console.log("C017 is being worked on by other-pc (embed)")' }, 'built', 'Busy on another computer'],
    ['stage', { stage: 'console.log("C017 no verified source text")' }, 'built', 'No usable source'],
    ['embed', { embed: 'console.error("RuntimeError: disk full");process.exit(1)' }, 'embedded', 'Failed'],
  ];
  await Promise.all(cases.map(async ([, answers, step, reason]) => {
    const root = runRepo({ C017: [{ text: TEXT }] });
    const result = await runWork(root, 'C017', { start: pipeline(root, answers).start, embedder });
    assert.equal(result.state, 'stopped');
    const at = stepsOf(root, 'C017')[step];
    assert.deepEqual([at.state, at.reason], ['stopped', reason]);
    if (reason === 'Failed') assert.match(readTrackerRecord(root, 'C017').studio.run!.detail!, /disk full/);
    const again = pipeline(root);
    assert.deepEqual(await runWork(root, 'C017', { start: again.start, embedder }), { state: 'done' });
    assert.deepEqual(again.calls, ['C017 restore', 'C017 stage', 'C017 embed', 'C017 snapshot']);
  }));
});

test('Fetched brings in a missing file only when its checksum is the register\'s', async () => {
  const get = (body: string): typeof fetch => async () => new Response(body, { headers: { 'content-type': 'text/plain' } });
  const root = runRepo({ C017: [{ sha256: shaOf(TEXT) }] });
  const file = join(root, ACQUISITION, 'inbox/C017/text-0.txt');
  const { start } = pipeline(root);
  assert.equal(stepsOf(root, 'C017').fetched.state, 'to do');
  const wrong = await runWork(root, 'C017', { start, embedder, fetchImpl: get('another text') });
  assert.equal(wrong.state === 'stopped' && wrong.reason, 'Checksum differs');
  assert.equal(existsSync(file), false);
  assert.deepEqual(await runWork(root, 'C017', { start, embedder, fetchImpl: get(TEXT) }), { state: 'done' });
  assert.equal(readFileSync(file, 'utf8'), TEXT);
});

test('a held book, a book with no source and an unknown book start no program', async () => {
  const root = runRepo({ C017: [{ text: TEXT }], C018: [], C019: [{ text: TEXT, verified: false }] }, ['C017']);
  const { start, calls } = pipeline(root);
  for (const [id, reason] of [['C017', 'Held'], ['C018', 'No usable source'], ['C019', 'No usable source']]) {
    const result = await runWork(root, id, { start, embedder });
    assert.equal(result.state === 'stopped' && result.reason, reason, id);
    assert.equal(stepsOf(root, id).fetched.reason, reason, id);
  }
  await assert.rejects(runWork(root, 'C999', { start, embedder }), refusal(400, 'Unknown work C999'));
  assert.deepEqual(calls, []);
});

test('a Latin book is not staged', async () => {
  const root = runRepo({ C017: [{ text: TEXT, language: 'la' }] });
  assert.deepEqual(await runWork(root, 'C017', { start: pipeline(root).start, embedder }), { state: 'done' });
  assert.equal(stepsOf(root, 'C017').staged.state, 'not needed');
  assert.equal(existsSync(join(root, ACQUISITION, 'outbox')), false);
});

test('books run one at a time in the order pressed; Stop ends the running one or takes a waiting one out', async () => {
  const root = runRepo({ C017: [{ text: TEXT }], C018: [{ text: `${TEXT}Two.` }], C019: [{ text: `${TEXT}Three.` }] });
  const { start, calls } = pipeline(root, { embed: 'setTimeout(() => {}, 60000)' });
  const queue = createRunQueue(root, { start, embedder });
  for (const id of ['C017', 'C018', 'C019', 'C018']) queue.add(id);
  assert.throws(() => queue.add('C999'), refusal(400, 'Unknown work C999'));
  await until(() => calls.includes('C017 embed'));
  assert.equal(stepsOf(root, 'C017', queue.active()).embedded.state, 'running');
  assert.equal(readTrackerRecord(root, 'C018').studio.run!.state, 'queued');
  await queue.stop('C018');
  assert.equal(readTrackerRecord(root, 'C018').studio.run, null);
  await queue.stop('C017');
  assert.equal(stepsOf(root, 'C017', queue.active()).embedded.reason, 'Stopped by you');
  await until(() => calls.includes('C019 embed'));
  assert.equal(calls.some((c) => c.startsWith('C018')), false);
  await queue.close();
  assert.deepEqual([...queue.active()], []);
  const { embedded } = stepsOf(root, 'C019', queue.active());
  assert.deepEqual([embedded.state, embedded.reason], ['stopped', 'Studio was closed']);
});

test('the Studio starts and stops a run, and refuses an unknown book', async (t) => {
  const root = runRepo({ C017: [{ text: TEXT }] });
  const { start, calls } = pipeline(root, { embed: 'setTimeout(() => {}, 60000)' });
  const server = createAdminStudioServer({ repoRoot: root, start, embedder });
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  t.after(() => { server.close(); });
  const post = (route: string, catalogueId: string) => fetch(
    `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/tracker/${route}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ catalogueId }) },
  );
  assert.equal((await post('run', 'C999')).status, 400);
  const started = await post('run', 'C017');
  assert.equal(started.status, 202);
  assert.equal((await started.json()).catalogueId, 'C017');
  await until(() => calls.includes('C017 embed'));
  const stopped = await (await post('stop', 'C017')).json();
  assert.equal(stopped.record.studio.run.reason, 'Stopped by you');
});

test('a snapshot from another computer does not let an old working database be embedded', async () => {
  const root = runRepo({ C017: [{ text: TEXT }] });
  const { start, calls } = pipeline(root);
  await runWork(root, 'C017', { start, embedder });
  const manifest = join(root, ACQUISITION, 'processed/C017/snapshots', 'a'.repeat(64), 'manifest.json');
  const value = JSON.parse(readFileSync(manifest, 'utf8'));
  writeFileSync(manifest, JSON.stringify({ ...value, counts: { ...value.counts, embeddings: 0 } }));
  assert.equal(stepsOf(root, 'C017').built.state, 'done');
  calls.length = 0;
  await runWork(root, 'C017', { start, embedder });
  assert.ok(calls.indexOf('C017 stage') >= 0 && calls.indexOf('C017 stage') < calls.indexOf('C017 embed'));
});

test('Stop during a download saves nothing and fetches no further volume', async () => {
  const root = runRepo({ C017: [{ sha256: shaOf(TEXT) }, { sha256: shaOf(`${TEXT}Two.`) }] });
  const stop = new AbortController();
  let asked = 0;
  const fetchImpl: typeof fetch = (_url, init) => new Promise((_done, fail) => {
    asked++;
    init!.signal!.addEventListener('abort', () => { fail(init!.signal!.reason as Error); });
    setTimeout(() => { stop.abort(); }, 20);
  });
  const result = await runWork(root, 'C017', { start: pipeline(root).start, embedder, fetchImpl, signal: stop.signal });
  assert.equal(result.state === 'stopped' && result.reason, 'Stopped by you');
  assert.equal(asked, 1);
  assert.equal(existsSync(join(root, ACQUISITION, 'inbox/C017')), false);
});

/** The real installer, with a download that waits after its first bytes; `before` runs once the connection is open. */
function installer(root: string, before: string): string[] {
  return ['-c', [
    'import sys, time, contextlib, pathlib; sys.dont_write_bytecode = True', `sys.path.insert(0, ${JSON.stringify(join(REPO_ROOT, 'scripts/library'))})`,
    'import cpu_embedder as e', `store = pathlib.Path(${JSON.stringify(root)}) / "store"`, 'part = pathlib.Path(str(e.model_store_path(store)) + ".part")',
    'class Slow:', '    n = 0', '    def read(self, size):', '        self.n += 1', '        if self.n > 1:',
    '            print("waiting", flush=True); time.sleep(60)', '        return b"half"',
    '@contextlib.contextmanager', 'def opened(request, timeout):', `    ${before}`, '    yield Slow()', 'e.urlopen = opened',
    'sys.argv = ["cpu_embedder.py", "prepare", "--store-root", str(store), "--runtime-dir", str(store / "rt"), "--discard-unfinished"]', 'e.main()',
  ].join('\n')];
}
const files = (dir: string) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.part'));

test('a first model download that is stopped leaves nothing behind', async () => {
  const root = scratchRepo();
  const stop = new AbortController();
  const start: StartProgram = (command, args, options) => {
    assert.deepEqual(args, ['scripts/library/cpu_embedder.py', 'prepare', '--discard-unfinished']);
    const child = spawn(command, installer(root, 'pass'), options);
    child.stdout!.once('data', () => {
      assert.equal(files(join(root, 'store')).length, 1);
      stop.abort();
    });
    return child;
  };
  const model = createEmbedder(root, { start, receiptPath: join(root, 'no-receipt.json') });
  await assert.rejects(model.ready(stop.signal), /Stopped by you/);
  assert.deepEqual(files(join(root, 'store')), []);
});

test('a download that another Studio started a moment earlier is not removed', () => {
  const root = scratchRepo();
  const run = spawnSync('python3', installer(root, 'part.write_bytes(b"theirs")'), { encoding: 'utf8' });
  assert.notEqual(run.status, 0);
  const [left] = files(join(root, 'store'));
  assert.equal(readFileSync(join(root, 'store', left), 'utf8'), 'theirs');
});

test('two Studios that stage one edition at once: the first review stays, the other is told', async () => {
  const root = scratchRepo();
  const go = join(root, 'go');
  const code = (who: string) => `const { writeIngestedPackage } = await import(${JSON.stringify(LIB)});
    const { createHash } = await import('node:crypto'); const { existsSync } = await import('node:fs');
    const sha = (b) => createHash('sha256').update(b).digest('hex');
    while (!existsSync(${JSON.stringify(go)})) {}
    let won = 0;
    for (let i = 0; i < 150; i++) {
      const canonicalBytes = Buffer.from('edition ' + i);
      try {
        writeIngestedPackage(${JSON.stringify(root)}, { editionId: 'race', sha256: sha(canonicalBytes), canonicalBytes, content: { provenance: 'p' } },
          null, { sha256: sha('t'), rawText: 't', sourceUrl: '${who}' });
        won++;
      } catch (err) { if (err.code !== 'EEXIST') throw err; }
    }
    console.log(won);`;
  const runs = ['a', 'b'].map((who) => new Promise<number>((done, fail) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code(who)], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (chunk) => { out += String(chunk); });
    child.once('close', (status) => { if (status) fail(new Error(`ended with ${status}`)); else done(Number(out)); });
  }));
  setTimeout(() => { writeFileSync(go, ''); }, 400);
  const won = await Promise.all(runs);
  assert.equal(won[0] + won[1], 150);
});

test('a run whose book was taken over leaves the new claim alone', () => {
  const root = scratchRepo();
  runPython(root, [
    'old = WorkClaim(D, "C017", "embed")', 'assert old.start()',
    'new = WorkClaim(D, "C017", "embed", take_over=True)', 'new.host = "other-machine"', 'assert new.start()',
    'old.beat(1, 9, force=True)', 'old.finish("failed", error="late")', 'old.release()',
  ].join('\n'));
  const { pipeline: marks } = readTrackerRecord(root, 'C017');
  assert.equal(marks.claim?.host, 'other-machine');
  assert.equal(marks.lastRun, null);
});

/** The workbook with one of its parts replaced. */
function withPart(name: string, change: (xml: string) => string): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'books-part-'));
  scratch.push(dir);
  const file = join(dir, 'book.xlsx');
  cpSync(join(REPO_ROOT, WORKBOOK_PATH), file);
  const script = [
    'import sys, zipfile', 'src, name, text = sys.argv[1], sys.argv[2], sys.stdin.buffer.read()',
    'z = zipfile.ZipFile(src); parts = [(i.filename, z.read(i)) for i in z.infolist()]; z.close()',
    'out = zipfile.ZipFile(src, "w", zipfile.ZIP_DEFLATED)',
    '[out.writestr(n, text if n == name else d) for n, d in parts]', 'out.close()',
  ].join('\n');
  const book = readWorkbook(readFileSync(file));
  const xml = Object.values(book.sheets).find((s) => s.path === name)!.xml;
  const run = spawnSync('python3', ['-I', '-c', script, file, name], { input: change(xml), maxBuffer: 1 << 28 });
  assert.equal(run.status, 0, String(run.stderr));
  return readFileSync(file);
}

test('a date typed in a spreadsheet program is imported as a date', () => {
  const { path } = readWorkbook(readFileSync(join(REPO_ROOT, WORKBOOK_PATH))).sheets[TRACKER_FIELDS.sources.sheet];
  let row = '';
  const bytes = withPart(path, (xml) => xml.replace(/<c r="L(\d+)"([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g, (whole, at: string, attributes: string) => {
    if (row || Number(at) < 8) return whole; // row 7 holds the headings
    row = at;
    return `<c r="L${at}"${attributes.replace(/\st="[^"]*"/, '')}><v>46380</v></c>`;
  }));
  const { differences, ignored } = diffWorkbook(REPO_ROOT, bytes);
  assert.deepEqual(differences.filter((d) => d.field === 'verificationDate').map((d) => d.workbook), ['2026-12-24']);
  assert.deepEqual(ignored.filter((i) => i.cell.endsWith(`!L${row}`)), []);
});

test('a year typed as text in the date column is not turned into a date', () => {
  const { path } = readWorkbook(readFileSync(join(REPO_ROOT, WORKBOOK_PATH))).sheets[TRACKER_FIELDS.sources.sheet];
  const bytes = withPart(path, (xml) => xml.replace(/<c r="L8"[^>]*?\/>/, '<c r="L8" t="inlineStr"><is><t>2026</t></is></c>'));
  const { differences, ignored } = diffWorkbook(REPO_ROOT, bytes);
  assert.deepEqual(differences.filter((d) => d.field === 'verificationDate'), []);
  assert.ok(ignored.some((i) => i.cell.endsWith('!L8') && i.reason === 'not an allowed value'));
});

test('workbook parts that are too large only together are refused', () => {
  const { path } = readWorkbook(readFileSync(join(REPO_ROOT, WORKBOOK_PATH))).sheets[TRACKER_FIELDS.sources.sheet];
  const bytes = withPart(path, (xml) => xml + ' '.repeat(32 * 1024 * 1024 - xml.length - 1000));
  assert.throws(() => readWorkbook(bytes), (err) => (err as TrackerError).status === 400);
});

test('a workbook part that unpacks to an unreasonable size is refused', () => {
  const { path } = readWorkbook(readFileSync(join(REPO_ROOT, WORKBOOK_PATH))).sheets[TRACKER_FIELDS.sources.sheet];
  const bytes = withPart(path, (xml) => xml + ' '.repeat(33 * 1024 * 1024));
  assert.ok(bytes.length < 200_000);
  assert.throws(() => readWorkbook(bytes), (err) => (err as TrackerError).status === 400);
});

test('a package whose files were not all written is not Staged, and Run writes the rest', async () => {
  const root = runRepo({ C017: [{ text: TEXT }] });
  const options = { start: pipeline(root).start, embedder };
  await runWork(root, 'C017', options);
  assert.equal(stepsOf(root, 'C017').staged.state, 'done');
  const outbox = join(root, ACQUISITION, 'outbox');
  const edition = join(outbox, readdirSync(outbox)[0]);
  const dir = join(edition, readdirSync(edition)[0]);
  rmSync(join(dir, 'source.txt'));
  rmSync(join(dir, 'edition.json'));
  assert.notEqual(stepsOf(root, 'C017').staged.state, 'done');
  await runWork(root, 'C017', options);
  assert.equal(stepsOf(root, 'C017').staged.state, 'done');
  assert.deepEqual(readdirSync(dir).sort(), ['edition.json', 'review.json', 'source.txt']);
});
