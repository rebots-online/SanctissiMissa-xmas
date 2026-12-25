/**
 * §L.47.9: decides, each time a piece finishes being made, whether a reading
 * may start or resume so that it reaches its end without running out of sound.
 */
export interface PlayAheadInput {
  /** Seconds spent making the pieces generated so far (a reused piece costs 0). */
  workSec: number;
  /** Seconds of sound those generated pieces hold. */
  madeSec: number;
  /** Characters of those generated pieces. */
  madeChars: number;
  /** Characters of all pieces still to come. */
  restChars: number;
  /** Characters of the pieces still to be generated (not the reused ones). */
  restGenChars: number;
  /** Characters of the longest piece still to be generated. */
  longestGenChars: number;
  /** Seconds of sound made and not yet played. */
  aheadSec: number;
  /** True when no piece is still to come. */
  allMade: boolean;
}
export interface PlayAheadDecision { needed: number; ready: boolean; percent: number }

export function playAhead(input: PlayAheadInput): PlayAheadDecision {
  if (input.allMade) return { needed: 0, ready: true, percent: 99 };
  if (!(input.madeSec > 0) || !(input.madeChars > 0)) return { needed: Infinity, ready: false, percent: 0 };
  const r = input.workSec / input.madeSec;
  const perChar = input.madeSec / input.madeChars;
  const restSound = perChar * input.restChars;
  const restWork = r * perChar * input.restGenChars;
  const longest = perChar * input.longestGenChars;
  const needed = 1.2 * Math.max(0, restWork - restSound) + Math.min(r, 1) * longest;
  const ready = input.aheadSec >= needed;
  const percent = needed > 0 ? Math.min(99, Math.floor(100 * input.aheadSec / needed)) : 99;
  return { needed, ready, percent };
}
