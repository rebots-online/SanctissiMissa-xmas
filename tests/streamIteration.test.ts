import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const root = join(import.meta.dirname, '..');
const run = promisify(execFile);

/** Runs `code` in a process whose streams cannot be read with `for await`, like Android 13's web view 109. */
async function inOlderWebView(code: string): Promise<string> {
  const older = 'delete ReadableStream.prototype[Symbol.asyncIterator]; delete ReadableStream.prototype.values;';
  const { stdout } = await run(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', `${older}\n${code}`], { cwd: root, timeout: 30_000, maxBuffer: 1 << 26 });
  return stdout.trim();
}
const speak = "const { phonemize } = await import('phonemizer'); console.log((await phonemize('In the Name of the Father', 'en-us')).join(' ')); process.exit(0);";
const iteration = "await import('./src/core/tts/streamIteration.ts');";

test('an older web view cannot turn text into sounds by itself', async () => {
  await assert.rejects(inOlderWebView(speak));
});

test('with the stream reading in place it can', async () => {
  assert.equal(await inOlderWebView(iteration + speak), 'ɪnðə nˈeɪm ʌvðə fˈɑːðɚ');
});

test('leaving the loop early ends the stream, and a failing stream says so', async () => {
  const out = await inOlderWebView(`${iteration}
    let ended = 0;
    const endless = new ReadableStream({ pull(c) { c.enqueue(1); }, cancel() { ended++; } });
    for await (const _ of endless) break;
    let said = '';
    try { for await (const _ of new ReadableStream({ start(c) { c.error(new Error('broken')); } })); } catch (e) { said = e.message; }
    console.log(ended, endless.locked, said);`);
  assert.equal(out, '1 false broken');
});

test('the voice worker loads it before anything else', () => {
  const worker = readFileSync(join(root, 'src/core/tts/kokoro.worker.ts'), 'utf8');
  assert.equal(/^import\s.*$/m.exec(worker)?.[0], "import './streamIteration.ts';");
});
