import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CITATION_LINE, activeWordAtTime, retimeWordsForRate, tokenizeEnglishLines, totalDurationMs } from '../src/core/tts/wordTiming.ts';
import { decideVoiceDownloadAction, detectNetworkMetering } from '../src/core/tts/meteredGate.ts';
import { KokoroTtsController, NOTE_SOUND_START, SOUND_START_LIMIT_MS, chooseModelId, type KokoroPieceAudio, type KokoroPorts } from '../src/core/tts/kokoroEngine.ts';
import { SharedAssetStore, type SharedLocationReport, type SharedModelFile } from '../src/core/storage/sharedAssets.ts';
import { KOKORO_MODEL, KOKORO_FULL_MODEL } from '../src/core/tts/kokoroAssets.ts';
import { requiredModelFiles } from '../src/core/model-store/registry.ts';
import { usesNativeKokoro, prefersFullModel } from '../src/core/tts/nativeKokoro.ts';

test('tokenizeEnglishLines maps spoken words to exact raw line/char offsets and skips rubric lines', () => {
  const sample = '!Rubric line skipped\n1:1 In the beginning was the Word.\nV. The Lord be with you.';
  const words = tokenizeEnglishLines(sample, 1.0);
  assert.equal(words[0].text, 'In');
  assert.equal(words[0].line, 1);
  assert.equal(sample.split('\n')[1].slice(words[0].start, words[0].end), 'In');

  const lord = words.find((w) => w.text === 'Lord');
  assert.ok(lord);
  assert.equal(lord.line, 2);
  assert.equal(sample.split('\n')[2].slice(lord.start, lord.end), 'Lord');

  // Lookup across duration
  assert.equal(activeWordAtTime(words, 0)?.text, 'In');
  assert.equal(activeWordAtTime(words, totalDurationMs(words) - 1)?.text, 'you');

  // Speed scaling halves total duration at 2.0x
  const faster = retimeWordsForRate(words, 1.0, 2.0);
  assert.ok(totalDurationMs(faster) < totalDurationMs(words));
});

test('meteredGate handles Wi-Fi silent preload, cellular consent card, wait-for-Wi-Fi, and cached asset reuse', () => {
  assert.equal(detectNetworkMetering({ onLine: false }), 'offline');
  assert.equal(detectNetworkMetering({ onLine: true, connection: { type: 'cellular' } }), 'metered');
  assert.equal(detectNetworkMetering({ onLine: true, connection: { type: 'wifi' } }), 'unmetered');

  assert.equal(
    decideVoiceDownloadAction({ alreadyCached: true, network: 'metered', cellularApproved: false, waitForWifi: false }),
    'use-cached',
  );
  assert.equal(
    decideVoiceDownloadAction({ alreadyCached: false, network: 'unmetered', cellularApproved: false, waitForWifi: false }),
    'download-silently',
  );
  assert.equal(
    decideVoiceDownloadAction({ alreadyCached: false, network: 'metered', cellularApproved: false, waitForWifi: false }),
    'prompt-cellular-consent',
  );
  assert.equal(
    decideVoiceDownloadAction({ alreadyCached: false, network: 'metered', cellularApproved: false, waitForWifi: true }),
    'deferred-wait-wifi',
  );
  assert.equal(
    decideVoiceDownloadAction({ alreadyCached: false, network: 'metered', cellularApproved: true, waitForWifi: false }),
    'download-silently',
  );
});

// The engine performs real Kokoro inference since 9289f12 (§L.30.2): speech is generated
// asynchronously in a worker and played through an audio element, neither of which exists
// in the node test runner. The earlier form of this test asserted the retired timer
// simulation (`playing` and a first word synchronously), which the application no longer
// does and must not do. What is synchronous and guaranteed is asserted here exactly;
// audible playback, seek and word advance are verified in the real application
// (CHECKLIST L.45 LF5) and get injected-port unit coverage with §L.47.
test('KokoroTtsController accepts a reading, reports loading honestly, and pauses, rates, times and stops cleanly', () => {
  const ctrl = new KokoroTtsController({ sharedAssets: new SharedAssetStore(), modelBaseUrl: '' });
  assert.equal(ctrl.snapshot().status, 'idle');
  ctrl.speakSection({
    nodeKey: 'book:haydock-commentary-en/john-1',
    title: 'St. John, Chapter 1',
    sourceLabel: 'Haydock Commentary',
    englishText: 'In the beginning was the Word, and the Word was with God, and the Word was God.',
  });
  const s1 = ctrl.snapshot();
  // No audio exists yet, so the controller must not claim to be playing or highlight a word.
  assert.equal(s1.status, 'loading');
  assert.equal(s1.activeNodeKey, 'book:haydock-commentary-en/john-1');
  assert.equal(s1.title, 'St. John, Chapter 1');
  assert.equal(s1.sourceLabel, 'Haydock Commentary');
  assert.equal(s1.activeWord, null);
  assert.equal(s1.currentWordIndex, -1);
  assert.equal(s1.elapsedMs, 0);
  assert.equal(s1.durationMs, 0);
  assert.equal(ctrl.getActiveEnglishText(), 'In the beginning was the Word, and the Word was with God, and the Word was God.');

  ctrl.cycleRate();
  assert.equal(ctrl.snapshot().rate, 1.25);

  ctrl.cycleSleepTimer();
  assert.equal(ctrl.snapshot().sleepTimerMinutes, 10);

  // Seeking before any audio exists must not invent progress.
  ctrl.seekBy(2);
  assert.equal(ctrl.snapshot().elapsedMs, 0);

  // Pausing while still preparing must hold: no autoplay later, and it says so.
  ctrl.togglePlayPause();
  assert.equal(ctrl.snapshot().status, 'paused');
  assert.equal(ctrl.snapshot().statusNote, 'Paused. The rest of the reading is still being prepared.');
  assert.equal(ctrl.snapshot().activeNodeKey, 'book:haydock-commentary-en/john-1');

  ctrl.stop();
  const s2 = ctrl.snapshot();
  assert.equal(s2.status, 'idle');
  assert.equal(s2.activeNodeKey, null);
  assert.equal(s2.sleepTimerMinutes, null);
  assert.equal(s2.words.length, 0);

  // An empty or rubric-only passage has nothing to speak and must end idle, not loading.
  ctrl.speakSection({ nodeKey: 'n', title: 't', sourceLabel: 's', englishText: '!Rubric only' });
  assert.equal(ctrl.snapshot().status, 'idle');
  assert.equal(ctrl.snapshot().activeNodeKey, null);
});

test('§L.45.2/§L.45.7 ownsPassage answers only the starting reader and releasePassage never touches playback', () => {
  const ctrl = new KokoroTtsController({ sharedAssets: new SharedAssetStore(), modelBaseUrl: '' });
  const a = () => {};
  const b = () => {};
  assert.equal(ctrl.ownsPassage(a), false);
  const request = { nodeKey: 'n', title: 't', sourceLabel: 's', englishText: 'Hello there.', onJumpToPassage: a };
  ctrl.speakSection(request);
  assert.equal(ctrl.ownsPassage(a), true);
  assert.equal(ctrl.ownsPassage(b), false);
  ctrl.releasePassage(b);
  assert.equal(ctrl.ownsPassage(a), true);
  const before = ctrl.snapshot();
  ctrl.releasePassage(a);
  assert.equal(ctrl.ownsPassage(a), false);
  assert.equal(ctrl.snapshot().activeNodeKey, 'n');
  assert.equal(ctrl.snapshot().status, before.status);
  ctrl.speakSection(request);
  assert.equal(ctrl.ownsPassage(a), true);
  ctrl.stop();
  assert.equal(ctrl.ownsPassage(a), false);
});

test('§L.47.7 a bracketed scripture reference on its own line yields no words and moves no other line', () => {
  for (const line of ['(Ex 16:6-7)', '(Ps 23:1)', '(2 Cor 3:4-9)', '(Judith 13, 22-25; 15:10)', '(Mat. 1:10.)']) {
    assert.equal(CITATION_LINE.test(line), true, line);
    assert.equal(tokenizeEnglishLines(line, 1).length, 0, line);
  }
  assert.deepEqual(
    tokenizeEnglishLines('(Sermon 6) on the Nativity of the Lord', 1).map(w => w.text),
    ['Sermon', '6', 'on', 'the', 'Nativity', 'of', 'the', 'Lord'],
  );
  const text = '(Ex 16:6-7)\nThis day you shall know that the Lord will come.\n(Ps 23:1)\nThe Lord’s are the earth and its fullness.';
  const lines = text.split('\n');
  const words = tokenizeEnglishLines(text, 1);
  assert.ok(words.length > 0);
  for (const w of words) {
    assert.ok(w.line === 1 || w.line === 3);
    assert.equal(lines[w.line].slice(w.start, w.end), w.text);
  }
  assert.equal(words[0].text, 'This');
  assert.equal(words[0].start, 0);
  const blanked = tokenizeEnglishLines(['', lines[1], '', lines[3]].join('\n'), 1);
  assert.deepEqual(words, blanked);
});

// §L.47.15 controller coverage with injected generator and audio ports.
interface FakeAudio extends KokoroPieceAudio { playing: boolean; released: boolean; finish(): void }
function harness() {
  const clock = { ms: 0 };
  const calls: string[] = [];
  const audios: FakeAudio[] = [];
  const waiting: { resolve(samples: Int16Array): void; reject(error: Error): void }[] = [];
  /** While set, a player's `play()` does not settle: the moment between pressing play and sound. */
  const hold: { gate: Promise<void> | null } = { gate: null };
  /** §L.61.1: the waits for a start to answer, in the order they were begun. */
  const timers: { ms: number; run(): void; cancelled: boolean }[] = [];
  const ports: Partial<KokoroPorts> = {
    ready: async () => true,
    now: () => clock.ms,
    after: (ms, run) => { const timer = { ms, run, cancelled: false }; timers.push(timer); return () => { timer.cancelled = true; }; },
    makePiece: text => new Promise<Int16Array>((resolve, reject) => { calls.push(text); waiting.push({ resolve, reject }); }),
    createAudio: (samples, rate) => {
      const audio: FakeAudio = {
        currentTime: 0, playbackRate: rate, onended: null, onerror: null, playing: false, released: false,
        async play() { this.playing = true; if (hold.gate) await hold.gate; },
        pause() { this.playing = false; },
        release() { this.released = true; },
        finish() { this.currentTime = samples.length / 24000; this.playing = false; this.onended?.(); },
      };
      audios.push(audio);
      return audio;
    },
  };
  const ctrl = new KokoroTtsController({ sharedAssets: new SharedAssetStore(), modelBaseUrl: '', ports });
  const flush = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
  /** Settles the oldest pending piece: `count` samples after `workMs` of making, or a failure. */
  const release = async (result: number | Error, workMs = 0) => {
    await flush();
    const next = waiting.shift();
    assert.ok(next, 'a piece is being made');
    clock.ms += workMs;
    if (typeof result === 'number') next.resolve(new Int16Array(result).fill(1)); else next.reject(result);
    await flush();
  };
  const speak = (englishText: string) => ctrl.speakSection({ nodeKey: 'n', title: 't', sourceLabel: 's', englishText });
  return { ctrl, audios, calls, clock, release, flush, speak, hold, timers, pending: () => waiting.length };
}
const THREE = 'Alpha beta.\nGamma delta.\nKappa sigma.';

test('§L.47.7 a sentence that occurs twice is made once and has two entries', async () => {
  const h = harness();
  h.speak('One two three.\nFour five.\nOne two three.');
  await h.release(24000, 100);
  await h.release(24000, 100);
  await h.flush();
  assert.deepEqual(h.calls, ['One two three.', 'Four five.']);
  assert.equal(h.pending(), 0);
  assert.equal(h.audios.length, 3);
  const s = h.ctrl.snapshot();
  assert.equal(s.durationMs, 3000);
  assert.deepEqual(s.words.slice(5).map(w => [w.text, w.line]), [['One', 2], ['two', 2], ['three', 2]]);
  assert.equal(s.statusNote, 'Word highlights are approximate.');
  h.ctrl.stop();
});

test('§L.47.9 status is playing only after the rule is met; durations and word spans add up piece by piece', async () => {
  const slow = harness();
  slow.speak(THREE);
  await slow.flush();
  assert.equal(slow.ctrl.snapshot().statusNote, 'Preparing the reading…');
  await slow.release(24000, 3000);
  assert.equal(slow.ctrl.snapshot().status, 'loading');
  assert.match(slow.ctrl.snapshot().statusNote ?? '', /^Preparing the reading so it plays without pauses… \d+%$/);
  assert.equal(slow.ctrl.snapshot().durationMs, 1000);
  assert.equal(slow.audios.some(a => a.playing), false);
  await slow.release(12000, 1500);
  assert.equal(slow.ctrl.snapshot().status, 'loading');
  assert.equal(slow.ctrl.snapshot().durationMs, 1500);
  await slow.release(24000, 3000);
  const done = slow.ctrl.snapshot();
  assert.equal(done.status, 'playing');
  assert.equal(done.durationMs, 2500);
  assert.equal(slow.audios[0].playing, true);
  assert.equal(done.words.length, 6);
  assert.equal(done.words[0].startMs, 0);
  for (let i = 1; i < done.words.length; i++) assert.ok(Math.abs(done.words[i].startMs - done.words[i - 1].endMs) < 1e-6);
  assert.ok(Math.abs(done.words[5].endMs - done.durationMs) < 1e-6);
  assert.ok(Math.abs(done.words[2].startMs - 1000) < 1e-6, 'the second piece starts where the first ends');
  slow.ctrl.stop();

  const fast = harness();
  fast.speak(THREE);
  await fast.release(24000, 100);
  assert.equal(fast.ctrl.snapshot().status, 'playing');
  assert.equal(fast.ctrl.snapshot().statusNote, 'Reading… 2 of 6 words prepared');
  await fast.release(24000, 100);
  assert.equal(fast.ctrl.snapshot().statusNote, 'Reading… 4 of 6 words prepared');
  await fast.release(24000, 100);
  assert.equal(fast.ctrl.snapshot().statusNote, 'Word highlights are approximate.');
  fast.ctrl.stop();
});

test('§L.47.10 pause while waiting does not auto-start', async () => {
  const h = harness();
  h.speak(THREE);
  await h.release(24000, 3000);
  assert.equal(h.ctrl.snapshot().status, 'loading');
  h.ctrl.togglePlayPause();
  assert.equal(h.ctrl.snapshot().status, 'paused');
  assert.equal(h.ctrl.snapshot().statusNote, 'Paused. The rest of the reading is still being prepared.');
  await h.release(24000, 3000);
  await h.release(24000, 3000);
  assert.equal(h.ctrl.snapshot().status, 'paused');
  assert.equal(h.ctrl.snapshot().statusNote, 'Word highlights are approximate.');
  assert.equal(h.audios.some(a => a.playing), false);
  h.ctrl.togglePlayPause();
  await h.flush();
  assert.equal(h.ctrl.snapshot().status, 'playing');
  assert.equal(h.audios[0].playing, true);
  h.ctrl.stop();
});

test('§L.47.10 seek crosses piece boundaries and lands in the right piece at the right offset', async () => {
  const h = harness();
  h.speak(THREE);
  for (let i = 0; i < 3; i++) await h.release(24000, 100);
  assert.equal(h.ctrl.snapshot().status, 'playing');
  h.audios[0].currentTime = 0.5;
  h.ctrl.seekBy(1);
  assert.equal(h.audios[0].playing, false);
  assert.equal(h.audios[1].playing, true);
  assert.equal(h.audios[1].currentTime, 0.5);
  assert.equal(h.ctrl.snapshot().elapsedMs, 1500);
  h.ctrl.seekBy(-15);
  assert.equal(h.audios[1].playing, false);
  assert.equal(h.audios[0].playing, true);
  assert.equal(h.audios[0].currentTime, 0);
  assert.equal(h.ctrl.snapshot().elapsedMs, 0);
  h.ctrl.seekBy(100);
  assert.equal(h.audios[2].playing, true);
  assert.equal(h.audios[2].currentTime, 1);
  assert.equal(h.ctrl.snapshot().elapsedMs, 3000);
  h.ctrl.setRate(1.5);
  assert.deepEqual(h.audios.map(a => a.playbackRate), [1.5, 1.5, 1.5]);
  h.ctrl.stop();
});

test('§L.47.10 an error on piece 3 leaves pieces 1 and 2 playable', async () => {
  const h = harness();
  h.speak(THREE);
  await h.release(24000, 100);
  await h.release(24000, 100);
  await h.release(new Error('boom'));
  const s = h.ctrl.snapshot();
  assert.equal(s.statusNote, "The voice couldn't start on this device. Press Listen to try again.");
  assert.equal(s.status, 'playing');
  assert.equal(s.durationMs, 2000);
  assert.equal(h.audios.length, 2);
  assert.equal(h.audios[0].playing, true);
  h.audios[0].finish();
  await h.flush();
  assert.equal(h.audios[1].playing, true);
  h.audios[1].finish();
  assert.equal(h.ctrl.snapshot().status, 'paused');
  assert.equal(h.ctrl.snapshot().elapsedMs, 2000);
  assert.equal(h.ctrl.snapshot().statusNote, "The voice couldn't start on this device. Press Listen to try again.");
  h.ctrl.stop();
});

test('§L.47.9 when the sound runs out W3 is shown and playing resumes by itself', async () => {
  const h = harness();
  h.speak('Alpha beta.\nGamma delta.\nKappa sigma.\nOmega theta.\nLambda zeta.');
  await h.release(24000, 100);
  assert.equal(h.ctrl.snapshot().status, 'playing');
  h.audios[0].finish();
  let s = h.ctrl.snapshot();
  assert.equal(s.status, 'loading');
  assert.equal(s.statusNote, 'Catching up so the reading plays without pauses… 0%');
  assert.equal(s.elapsedMs, 1000);
  await h.release(24000, 100);
  s = h.ctrl.snapshot();
  assert.equal(s.status, 'playing');
  assert.equal(h.audios[1].playing, true);
  assert.equal(h.audios[1].currentTime, 0);
  h.ctrl.stop();
});

test('§L.47.10 stop releases every piece and discards a piece still being made', async () => {
  const h = harness();
  h.speak('Alpha beta.\nGamma delta.\nKappa sigma.\nOmega theta.');
  for (let i = 0; i < 3; i++) await h.release(24000, 100);
  assert.equal(h.audios.length, 3);
  h.ctrl.stop();
  assert.deepEqual(h.audios.map(a => a.released), [true, true, true]);
  assert.equal(h.audios.some(a => a.playing), false);
  assert.equal(h.ctrl.snapshot().status, 'idle');
  assert.equal(h.ctrl.snapshot().words.length, 0);
  await h.release(24000, 100);
  assert.equal(h.audios.length, 3);
  assert.equal(h.ctrl.snapshot().status, 'idle');
});

const FIVE = 'Alpha beta.\nGamma delta.\nKappa sigma.\nOmega theta.\nLambda zeta.';
test('§L.47.10 forward to the end of the sound made so far, while catching up, goes on to the next piece and does not replay the last', async () => {
  const h = harness();
  h.speak(FIVE);
  await h.release(24000, 100);
  h.audios[0].finish();
  assert.equal(h.ctrl.snapshot().status, 'loading');
  h.ctrl.seekBy(15);
  assert.equal(h.ctrl.snapshot().elapsedMs, 1000);
  assert.equal(h.audios[0].playing, false);
  await h.release(24000, 100);
  assert.equal(h.ctrl.snapshot().status, 'playing');
  assert.equal(h.audios[0].playing, false, 'the finished piece is not played again');
  assert.equal(h.audios[1].playing, true);
  assert.equal(h.audios[1].currentTime, 0);
  h.ctrl.stop();
});

test('§L.47.10 pause pressed while the player is still starting stands: no sound follows', async () => {
  const h = harness();
  let open!: () => void;
  h.hold.gate = new Promise<void>(resolve => { open = resolve; });
  h.speak('Alpha beta.');
  await h.release(24000, 100);
  assert.equal(h.ctrl.snapshot().status, 'loading', 'the player has not confirmed the start yet');
  h.ctrl.togglePlayPause();
  assert.equal(h.ctrl.snapshot().status, 'paused');
  open(); h.hold.gate = null;
  await h.flush();
  assert.equal(h.ctrl.snapshot().status, 'paused');
  assert.equal(h.audios[0].playing, false);
  h.ctrl.togglePlayPause();
  await h.flush();
  assert.equal(h.ctrl.snapshot().status, 'playing');
  assert.equal(h.audios[0].playing, true);
  h.ctrl.stop();
});

test('§L.47.10 a seek to the end while paused stays paused, and play then waits for the next piece', async () => {
  const h = harness();
  h.speak(FIVE);
  await h.release(24000, 100);
  assert.equal(h.ctrl.snapshot().status, 'playing');
  h.ctrl.togglePlayPause();
  assert.equal(h.ctrl.snapshot().status, 'paused');
  h.ctrl.seekBy(15);
  h.audios[0].finish(); // a real player reports the end when it is moved there
  let s = h.ctrl.snapshot();
  assert.equal(s.status, 'paused');
  assert.equal(s.elapsedMs, 1000);
  h.ctrl.togglePlayPause();
  await h.flush();
  s = h.ctrl.snapshot();
  assert.equal(s.status, 'loading');
  assert.equal(h.audios[0].playing, false);
  await h.release(24000, 100);
  assert.equal(h.ctrl.snapshot().status, 'playing');
  assert.equal(h.audios[1].playing, true);
  h.ctrl.stop();
});

/* §L.47.2 / §L.47.12 — which of the two models is used when the listener has chosen none. */
const FULL = KOKORO_FULL_MODEL.id;
const COMPACT = KOKORO_MODEL.id;
test('§L.47.6 outside the application nothing is native, and a page that is not isolated does not prefer the full model', () => {
  assert.equal(usesNativeKokoro(), false);
  assert.equal(prefersFullModel(), false);
});

test('§L.47.2 chooseModelId: what is on the device first, the full model before the compact one, and a stored choice always wins', () => {
  assert.equal(chooseModelId(null, false, false, false), COMPACT);
  assert.equal(chooseModelId(null, false, false, true), FULL);
  assert.equal(chooseModelId(null, false, true, false), COMPACT);
  assert.equal(chooseModelId(null, false, true, true), COMPACT);
  assert.equal(chooseModelId(null, true, true, false), FULL);
  assert.equal(chooseModelId(null, true, false, false), FULL);
  for (const present of [[false, false], [false, true], [true, false], [true, true]] as const) for (const prefers of [false, true]) {
    assert.equal(chooseModelId(COMPACT, present[0], present[1], prefers), COMPACT);
    assert.equal(chooseModelId(FULL, present[0], present[1], prefers), FULL);
  }
  assert.equal(chooseModelId('some-other-model', false, false, false), COMPACT, 'an id that is not registered is not a choice');
});

class PresenceStore extends SharedAssetStore {
  private readonly here: Set<string>;
  constructor(here: Set<string>) { super(); this.here = here; }
  override async getLocationReport(): Promise<SharedLocationReport> { return { state: 'private-only', mode: 'web-origin-idb', unwritablePath: null }; }
  override canRequestSharedFolder(): boolean { return false; }
  override async modelPresence(model: SharedModelFile): Promise<'shared' | 'private' | null> { return this.here.has(model.sha256) ? 'private' : null; }
  override async getModelBytes(): Promise<Uint8Array | null> { return null; }
  override async getPrivateModelBytes(): Promise<Uint8Array | null> { return null; }
  override async getMeta(): Promise<null> { return null; }
  override async getAssetBytes(): Promise<null> { return null; }
}
async function chosenModel(here: Set<string>, isolated: boolean, storedId: string | null): Promise<string> {
  const globals = globalThis as { crossOriginIsolated?: boolean; localStorage?: unknown };
  const memory = new Map<string, string>(storedId ? [['sanctissimissa.tts.model.v1', storedId]] : []);
  const before = { isolated: globals.crossOriginIsolated, storage: globals.localStorage };
  globals.crossOriginIsolated = isolated;
  globals.localStorage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); }, removeItem: (key: string) => { memory.delete(key); } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error('no network in this test'); }) as typeof fetch;
  try {
    const ctrl = new KokoroTtsController({ sharedAssets: new PresenceStore(here), modelBaseUrl: '' });
    await ctrl.ensureVoiceReady();
    // The automatic choice is used and never stored: only the listener's own choice is remembered.
    assert.equal(memory.get('sanctissimissa.tts.model.v1') ?? null, storedId);
    return ctrl.snapshot().selectedModelId;
  } finally {
    globalThis.fetch = realFetch;
    if (before.isolated === undefined) delete globals.crossOriginIsolated; else globals.crossOriginIsolated = before.isolated;
    if (before.storage === undefined) delete globals.localStorage; else globals.localStorage = before.storage;
  }
}
test('§L.47.2 the controller chooses the model once from what is on the device, and a stored id wins in each case', async () => {
  const of = (model: typeof KOKORO_MODEL) => new Set(requiredModelFiles(model, 'af_heart').map(file => file.sha256));
  const none = new Set<string>();
  const both = new Set([...of(KOKORO_FULL_MODEL), ...of(KOKORO_MODEL)]);
  assert.equal(await chosenModel(none, false, null), COMPACT, 'nothing here, page not isolated');
  assert.equal(await chosenModel(none, true, null), FULL, 'nothing here, page isolated');
  assert.equal(await chosenModel(of(KOKORO_MODEL), true, null), COMPACT, 'the compact files are here: no download is asked for');
  assert.equal(await chosenModel(both, false, null), FULL, 'both are here');
  for (const here of [none, of(KOKORO_MODEL), of(KOKORO_FULL_MODEL), both]) for (const isolated of [false, true]) {
    assert.equal(await chosenModel(here, isolated, COMPACT), COMPACT);
    assert.equal(await chosenModel(here, isolated, FULL), FULL);
  }
});

// §L.61.1: a start that never answers is said in words.
const NEVER = new Promise<void>(() => {});
async function unanswered() {
  const h = harness();
  h.hold.gate = NEVER;
  h.speak(THREE);
  await h.release(24000, 10);
  await h.release(24000, 10);
  await h.release(24000, 10);
  await h.flush();
  return h;
}
test('§L.61.1 a start that never answers is paused with S1 after 10 seconds', async () => {
  const h = await unanswered();
  assert.equal(SOUND_START_LIMIT_MS, 10000);
  assert.equal(NOTE_SOUND_START, 'Sound could not start. Press play to try again.');
  const timer = h.timers.at(-1)!;
  assert.equal(timer.ms, 10000);
  assert.equal(timer.cancelled, false);
  assert.equal(h.audios[0].playing, true);
  timer.run();
  const s = h.ctrl.snapshot();
  assert.equal(s.status, 'paused');
  assert.equal(s.statusNote, NOTE_SOUND_START);
  assert.equal(h.audios[0].playing, false);
  // Pressing play runs the same rule again.
  const before = h.timers.length;
  h.ctrl.togglePlayPause();
  await h.flush();
  assert.equal(h.timers.length, before + 1);
  assert.equal(h.timers.at(-1)!.cancelled, false);
  h.timers.at(-1)!.run();
  assert.equal(h.ctrl.snapshot().statusNote, NOTE_SOUND_START);
  h.ctrl.stop();
});
test('§L.61.1 a start that answers cancels the wait, and a late firing changes nothing', async () => {
  const h = harness();
  h.speak(THREE);
  await h.release(24000, 10);
  await h.release(24000, 10);
  await h.release(24000, 10);
  await h.flush();
  assert.equal(h.ctrl.snapshot().status, 'playing');
  assert.ok(h.timers.length > 0);
  assert.ok(h.timers.every(timer => timer.cancelled));
  h.timers.at(-1)!.run();
  assert.equal(h.ctrl.snapshot().status, 'playing');
  assert.notEqual(h.ctrl.snapshot().statusNote, NOTE_SOUND_START);
  h.ctrl.stop();
});
test('§L.61.1 pause, stop and moving to another piece each cancel the wait', async () => {
  const paused = await unanswered();
  paused.ctrl.pause();
  assert.equal(paused.timers.at(-1)!.cancelled, true);
  paused.timers.at(-1)!.run();
  assert.notEqual(paused.ctrl.snapshot().statusNote, NOTE_SOUND_START);
  paused.ctrl.stop();

  const stopped = await unanswered();
  stopped.ctrl.stop();
  assert.equal(stopped.timers.at(-1)!.cancelled, true);

  const moved = await unanswered();
  const first = moved.timers.at(-1)!;
  assert.equal(first.cancelled, false);
  moved.ctrl.seekBy(1.5);
  // The wait for the first piece is over; the piece moved to starts by the same rule, with its own wait.
  assert.equal(first.cancelled, true);
  assert.equal(moved.timers.filter(timer => !timer.cancelled).length, 1);
  assert.notEqual(moved.timers.at(-1), first);
  moved.ctrl.stop();
});

test('§L.61.1 pieces made during the wait do not begin it anew', async () => {
  const h = await unanswered();
  // Three pieces arrived while the first start was unanswered: one wait, never restarted.
  assert.equal(h.timers.length, 1);
  assert.equal(h.timers[0].cancelled, false);
  h.ctrl.stop();
});
test('§L.61.1 S1 stays when the given-up start is refused late and when the last piece arrives after it', async () => {
  const h = harness();
  let refuse: (error: Error) => void = () => {};
  h.hold.gate = new Promise<void>((_, reject) => { refuse = reject; });
  h.speak(THREE);
  await h.release(24000, 10);
  await h.release(24000, 10);
  await h.flush();
  assert.equal(h.timers.filter(timer => !timer.cancelled).length, 1);
  h.timers.find(timer => !timer.cancelled)!.run();
  assert.equal(h.ctrl.snapshot().statusNote, NOTE_SOUND_START);
  // A real player refuses the pending start when it is paused.
  refuse(new Error('The play() request was interrupted by a call to pause().'));
  await h.flush();
  assert.equal(h.ctrl.snapshot().status, 'paused');
  assert.equal(h.ctrl.snapshot().statusNote, NOTE_SOUND_START);
  // Making continues; the last piece does not replace the message.
  await h.release(24000, 10);
  await h.flush();
  assert.equal(h.ctrl.snapshot().durationMs, 3000);
  assert.equal(h.ctrl.snapshot().statusNote, NOTE_SOUND_START);
  // Pressing play asks again, with a new wait, and an answer plays.
  h.hold.gate = null;
  h.ctrl.togglePlayPause();
  await h.flush();
  assert.equal(h.ctrl.snapshot().status, 'playing');
  assert.notEqual(h.ctrl.snapshot().statusNote, NOTE_SOUND_START);
  // The first wait fired; the second was ended by the answer.
  assert.equal(h.timers.length, 2);
  assert.equal(h.timers[1].cancelled, true);
  h.ctrl.stop();
});
