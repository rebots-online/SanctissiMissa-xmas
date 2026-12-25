/** §L.46.2 — the page side of the corpus transport contract. */
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { CORPUS_CHUNK_BYTES, loadCorpusBytes } from '../src/core/data/loadCorpus.ts';

type Args = { offset: number; length: number };
const g = globalThis as { window?: unknown };
const realFetch = globalThis.fetch;
afterEach(() => { delete g.window; globalThis.fetch = realFetch; });

function corpusOf(length: number): Uint8Array {
  const bytes = new Uint8Array(length).map((_, i) => (i * 31 + (i >> 12)) & 255);
  bytes.set(new TextEncoder().encode('SQLite format 3\0'));
  return bytes;
}

function nativeApp(corpus: Uint8Array, cut = 0) {
  const requests: Args[] = [];
  let running = 0;
  g.window = {
    __TAURI_INTERNALS__: {
      async invoke(command: string, args: Args) {
        if (command === 'corpus_length') return corpus.length;
        assert.equal(command, 'load_corpus_chunk');
        assert.equal(running, 0, 'a request started before the previous one ended');
        running++;
        requests.push({ offset: args.offset, length: args.length });
        await new Promise((resolve) => setTimeout(resolve, 1));
        running--;
        return corpus.slice(args.offset, args.offset + args.length - cut).buffer;
      },
    },
  };
  return requests;
}

for (const [name, length, sizes] of [
  ['a multiple of the piece size', CORPUS_CHUNK_BYTES * 2, [CORPUS_CHUNK_BYTES, CORPUS_CHUNK_BYTES]],
  ['not a multiple of the piece size', CORPUS_CHUNK_BYTES * 2 + 777, [CORPUS_CHUNK_BYTES, CORPUS_CHUNK_BYTES, 777]],
] as const) {
  test(`pieces are requested one after another and cover a length that is ${name}`, async () => {
    const corpus = corpusOf(length);
    const requests = nativeApp(corpus);
    const loaded = await loadCorpusBytes();
    assert.ok(Buffer.from(loaded.buffer).equals(Buffer.from(corpus.buffer)));
    assert.deepEqual(requests.map((r) => r.length), [...sizes]);
    let next = 0;
    for (const r of requests) { assert.equal(r.offset, next); next += r.length; }
    assert.equal(next, length);
  });
}

test('a short piece is an error, not a partial corpus', async () => {
  nativeApp(corpusOf(100), 1);
  await assert.rejects(loadCorpusBytes(), { message: 'corpus chunk at 0: expected 100 bytes, received 99' });
});

test('bytes that are not a SQLite database are refused', async () => {
  const corpus = corpusOf(100);
  corpus[15] = 1;
  nativeApp(corpus);
  await assert.rejects(loadCorpusBytes(), { message: 'corpus is not a SQLite database' });
});

test('the web application still fetches /missal.db', async () => {
  const asked: unknown[] = [];
  globalThis.fetch = (async (url: unknown) => { asked.push(url); return new Response(new Uint8Array([1, 2, 3])); }) as typeof fetch;
  assert.deepEqual([...await loadCorpusBytes()], [1, 2, 3]);
  assert.deepEqual(asked, ['/missal.db']);
});
