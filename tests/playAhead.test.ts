import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playAhead } from '../src/core/tts/playAhead.ts';

// The ten pieces of the Introit of 24 December as measured (§L.47 evidence): 34.3 s of speech.
const CHARS = [11, 2, 105, 9, 79, 62, 73, 5, 2, 105];
const PER_CHAR = 34.3 / 453;

test('§L.47.9 needed equals the formula at 0.3, 1.0, 1.03 and 2.4 times speech', () => {
  for (const r of [0.3, 1.0, 1.03, 2.4]) {
    const madeSec = 118 * PER_CHAR;
    const decision = playAhead({ workSec: r * madeSec, madeSec, madeChars: 118, restChars: 335, restGenChars: 335, longestGenChars: 105, aheadSec: madeSec, allMade: false });
    const expected = 1.2 * Math.max(0, r - 1) * 335 * PER_CHAR + Math.min(r, 1) * 105 * PER_CHAR;
    assert.ok(Math.abs(decision.needed - expected) < 1e-9, `needed at r=${r}`);
    assert.equal(decision.ready, r !== 2.4, `ready at r=${r}`);
  }
});

test('§L.47.9 edge cases: everything made, nothing made, and the percentage cap', () => {
  const base = { workSec: 1, madeSec: 1, madeChars: 10, restChars: 10, restGenChars: 10, longestGenChars: 10, aheadSec: 1, allMade: false };
  assert.deepEqual(playAhead({ ...base, allMade: true }), { needed: 0, ready: true, percent: 99 });
  const none = playAhead({ ...base, madeSec: 0, workSec: 0, aheadSec: 0 });
  assert.equal(none.ready, false);
  assert.equal(none.percent, 0);
  assert.equal(playAhead({ ...base, aheadSec: 1000 }).percent, 99);
  assert.equal(playAhead({ ...base, restGenChars: 0, longestGenChars: 0, aheadSec: 0 }).percent, 99);
});

function simulate(chars: number[], rateOf: (piece: number) => number) {
  let work = 0, made = 0, madeChars = 0, ahead = 0;
  let playing = false, started = false, stalls = 0, resumes = 0, startedAfter = -1;
  for (let k = 0; k < chars.length; k++) {
    const sound = PER_CHAR * chars[k];
    const making = rateOf(k) * sound;
    if (playing) {
      if (ahead < making - 1e-12) { ahead = 0; playing = false; stalls++; }
      else ahead -= making;
    }
    work += making; made += sound; madeChars += chars[k]; ahead += sound;
    const rest = chars.slice(k + 1);
    const restChars = rest.reduce((n, c) => n + c, 0);
    const decision = playAhead({ workSec: work, madeSec: made, madeChars, restChars, restGenChars: restChars, longestGenChars: Math.max(0, ...rest), aheadSec: ahead, allMade: k === chars.length - 1 });
    if (!playing && decision.ready) {
      playing = true;
      if (started) resumes++; else { started = true; startedAfter = k + 1; }
    }
  }
  return { stalls, resumes, startedAfter };
}

test('§L.47.9 a reading that starts when the rule says never runs out when the rate holds', () => {
  for (const r of [0.3, 1.0, 1.03]) assert.deepEqual(simulate(CHARS, () => r), { stalls: 0, resumes: 0, startedAfter: 3 }, `r=${r}`);
  assert.deepEqual(simulate(CHARS, () => 2.4), { stalls: 0, resumes: 0, startedAfter: 7 });
});

test('§L.47.9 with the rate doubled halfway it runs out once and resumes once', () => {
  const result = simulate(CHARS, k => (k < 5 ? 1.0 : 2.0));
  assert.equal(result.stalls, 1);
  assert.equal(result.resumes, 1);
});
