/** Local feedback. Navigation never waits for audio. */
const key = 'sam.scripture.sound.v1';
let enabled = false;
try { enabled = localStorage.getItem(key) === '1'; } catch { /* session only */ }
let context: AudioContext | undefined;
let pending: number | undefined;
let lastHover = -Infinity;
export const soundEnabled = () => enabled;
export function cancelHoverSound() { window.clearTimeout(pending); }
export function armSound() {
  if (!enabled || typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume().catch(() => {});
  } catch { /* embedded readers may lack audio */ }
}
export function cue(kind: 'hover' | 'book' | 'chapter' | 'verse') {
  cancelHoverSound();
  if (!enabled) return;
  if (kind !== 'hover') armSound();
  const audio = context;
  if (!audio || audio.state !== 'running') return;
  const tone = (hz: number, delay: number, peak: number, duration: number) => {
    const osc = audio.createOscillator();
    const envelope = audio.createGain();
    const start = audio.currentTime + delay;
    osc.frequency.value = hz;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(peak, start + .009);
    envelope.gain.exponentialRampToValueAtTime(.00001, start + duration);
    osc.connect(envelope).connect(audio.destination);
    osc.onended = () => { osc.disconnect(); envelope.disconnect(); };
    osc.start(start);
    osc.stop(start + duration);
  };
  if (kind === 'hover') {
    tone(196, 0, .035, .62);
    tone(393, 0, .012, .38);
    tone(588, .006, .005, .22);
  } else if (kind === 'verse') {
    tone(392, 0, .044, .48);
    tone(587.33, .068, .028, .65);
  } else {
    tone(kind === 'book' ? 293.66 : 392, 0, .04, .26);
    tone(1175, 0, .012, .056);
  }
}
export function hoverSound() {
  cancelHoverSound();
  if (!enabled) return;
  pending = window.setTimeout(() => {
    const now = performance.now();
    if (now - lastHover < 440) return;
    lastHover = now;
    cue('hover');
  }, 190);
}
export function setSoundEnabled(value: boolean) {
  enabled = value;
  try { localStorage.setItem(key, value ? '1' : '0'); } catch { /* session only */ }
  cancelHoverSound();
  if (value) {
    armSound();
    const audio = context;
    if (audio) void audio.resume().then(() => { if (context === audio) cue('hover'); }).catch(() => {});
  } else if (context) {
    void context.close().catch(() => {});
    context = undefined;
  }
}
