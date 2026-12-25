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

test('KokoroTtsController drives playback, seek, rate cycling, sleep timer, and stop cleanly', () => {
  const ctrl = new KokoroTtsController({ sharedAssets: new SharedAssetStore(), modelBaseUrl: '' });
  ctrl.speakSection({
    nodeKey: 'book:haydock-commentary-en/john-1',
    title: 'St. John, Chapter 1',
    sourceLabel: 'Haydock Commentary',
    englishText: 'In the beginning was the Word, and the Word was with God, and the Word was God.',
  });
  const s1 = ctrl.snapshot();
  assert.equal(s1.status, 'playing');
  assert.equal(s1.activeWord?.text, 'In');

  ctrl.cycleRate();
  assert.equal(ctrl.snapshot().rate, 1.25);

  ctrl.cycleSleepTimer();
  assert.equal(ctrl.snapshot().sleepTimerMinutes, 10);

  ctrl.seekBy(2);
  assert.ok(ctrl.snapshot().elapsedMs > 0);

  ctrl.togglePlayPause();
  assert.equal(ctrl.snapshot().status, 'paused');

  ctrl.stop();
  assert.equal(ctrl.snapshot().status, 'idle');
  assert.equal(ctrl.snapshot().activeNodeKey, null);
});
