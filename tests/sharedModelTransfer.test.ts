import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { stepsOf, SharedAssetStore } from '../src/core/storage/sharedAssets.ts';

/* §L.47.11: a model file is written as it arrives, in steps of a fixed size. */

const STEP = 4_194_304;
async function* arriving(sizes: number[]): AsyncGenerator<Uint8Array> {
  let seed = 7;
  for (const size of sizes) {
    const chunk = new Uint8Array(size);
    for (let i = 0; i < size; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; chunk[i] = seed & 255; }
    yield chunk;
  }
}
async function whole(sizes: number[]): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const chunk of arriving(sizes)) parts.push(chunk);
  return Buffer.concat(parts);
}
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

test('§L.47.11 steps are the arriving bytes, regrouped: every step but the last is exactly one step long', async () => {
  const sizes = [1, 7, 5_000_000];
  const steps: Uint8Array[] = [];
  // A step's buffer is not reused after it is handed over, so keeping them is safe.
  for await (const step of stepsOf(arriving(sizes), STEP)) steps.push(step);
  assert.deepEqual(steps.map(step => step.length), [STEP, 5_000_008 - STEP]);
  const joined = Buffer.concat(steps);
  const input = await whole(sizes);
  assert.equal(joined.length, input.length);
  assert.ok(joined.equals(input), 'byte-identical');
  assert.equal(sha(joined), sha(input));
});

test('§L.47.11 an input that is an exact number of steps ends on a full step, and an empty input yields none', async () => {
  const exact: number[] = [];
  for await (const step of stepsOf(arriving([STEP - 5, 5, STEP]), STEP)) exact.push(step.length);
  assert.deepEqual(exact, [STEP, STEP]);
  let none = 0;
  for await (const step of stepsOf(arriving([]), STEP)) none += 1 + step.length;
  for await (const step of stepsOf(arriving([0, 0]), STEP)) none += 1 + step.length;
  assert.equal(none, 0);
});

test('§L.47.11 a streamed write is refused outside the application, without reading the stream', async () => {
  let read = 0;
  async function* counted(): AsyncGenerator<Uint8Array> { read++; yield new Uint8Array(1); }
  const file = { repo: 'owner/repo', path: 'onnx/model.onnx', sha256: 'a'.repeat(64), byteLength: 1 };
  await assert.rejects(new SharedAssetStore().putModelStream(file, counted(), () => undefined), /Streamed model writes need the application/);
  assert.equal(read, 0);
});

test('§L.47.11 a download that stops part-way ends its write session, so the application discards what it staged', async () => {
  const calls: string[] = [];
  const globals = globalThis as unknown as { isTauri?: boolean; window?: unknown };
  const before = { isTauri: globals.isTauri, window: globals.window };
  globals.isTauri = true;
  globals.window = {
    __TAURI_INTERNALS__: {
      invoke: async (command: string, args: { request?: { op: string } } | Uint8Array) => {
        const op = command === 'shared_model_write' ? 'raw-step' : (args as { request: { op: string } }).request.op;
        calls.push(op);
        if (op === 'model-begin') return { present: false };
        if (op === 'model-finish') throw new Error('Shared model integrity verification failed');
        return {};
      },
    },
  };
  try {
    async function* cutOff(): AsyncGenerator<Uint8Array> {
      yield new Uint8Array(STEP);
      throw new Error('The connection was closed');
    }
    const file = { repo: 'owner/repo', path: 'onnx/model.onnx', sha256: 'b'.repeat(64), byteLength: STEP * 2 };
    const saved: number[] = [];
    // The error reported is the download's own, not the check's.
    await assert.rejects(new SharedAssetStore().putModelStream(file, cutOff(), n => saved.push(n)), /The connection was closed/);
    assert.deepEqual(calls, ['model-begin', 'raw-step', 'model-finish']);
    assert.deepEqual(saved, [STEP]);
  } finally {
    globals.isTauri = before.isTauri;
    globals.window = before.window;
  }
});
