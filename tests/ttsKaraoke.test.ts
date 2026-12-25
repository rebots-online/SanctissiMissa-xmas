import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeWordAtTime, retimeWordsForRate, tokenizeEnglishLines, totalDurationMs } from '../src/core/tts/wordTiming.ts';
import { decideVoiceDownloadAction, detectNetworkMetering } from '../src/core/tts/meteredGate.ts';
import { KokoroTtsController } from '../src/core/tts/kokoroEngine.ts';
import { SharedAssetStore } from '../src/core/storage/sharedAssets.ts';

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
  assert.equal(ctrl.snapshot().statusNote, 'Paused; Kokoro audio is still being prepared.');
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
