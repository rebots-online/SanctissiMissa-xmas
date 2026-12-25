import { useKokoroTts } from '../../core/tts/kokoroEngine.ts';
import { VOICE_FILES, type KokoroVoiceId } from '../../core/tts/kokoroAssets.ts';
import VoiceGateCard from './VoiceGateCard.tsx';

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Persistent docked bottom mini-player for Kokoro-82M English TTS with glowing
 * karaoke word-highlight. Survives navigation across Mass, Office, Scripture,
 * Mass Reference, and Bookstore/Library views.
 */
export default function AudioMiniPlayer() {
  const { state, controller } = useKokoroTts();
  if (!state.activeNodeKey) return null;

  const pct = state.durationMs > 0 ? Math.min(100, (state.elapsedMs / state.durationMs) * 100) : 0;

  return (
    <aside className="tts-mini-player" aria-label="On-device English audio player" data-tts-status={state.status}>
      <VoiceGateCard state={state} controller={controller} />
      <label className="tts-mini-meta">English Kokoro voice <select value={state.voiceId} onChange={e => controller.setVoice(e.target.value as KokoroVoiceId)}>{Object.keys(VOICE_FILES).map(id => <option key={id} value={id}>{id.slice(3)} · {id[0] === 'a' ? 'US' : 'UK'} · {id[1] === 'f' ? 'Female' : 'Male'}</option>)}</select></label>
      <div className="tts-mini-progress" aria-hidden="true">
        <div className="tts-mini-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="tts-mini-row">
        <button
          type="button"
          className="tts-mini-jump"
          onClick={() => controller.jumpToPassage()}
          title="Jump to active passage"
        >
          <span className="tts-mini-badge">{state.modelStatus === 'ready' ? 'Kokoro-82M' : 'Kokoro-82M (not ready)'}</span>
          <span className="tts-mini-title">{state.title}</span>
          <span className="tts-mini-meta">
            {state.sourceLabel} · {formatClock(state.elapsedMs)} / {formatClock(state.durationMs)}
            {state.activeWord ? ` · “${state.activeWord.text}”` : ''}
          </span>
        </button>

        <div className="tts-mini-controls">
          <button
            type="button"
            className="tts-ctrl-btn"
            aria-label="Rewind 15 seconds"
            title="Rewind 15s"
            onClick={() => controller.seekBy(-15)}
          >
            −15s
          </button>
          <button
            type="button"
            className="tts-ctrl-btn primary"
            aria-label={state.status === 'playing' || state.status === 'loading' ? 'Pause reading' : 'Resume reading'}
            onClick={() => controller.togglePlayPause()}
          >
            {state.status === 'playing' || state.status === 'loading' ? '❚❚' : '▶'}
          </button>
          <button
            type="button"
            className="tts-ctrl-btn"
            aria-label="Forward 15 seconds"
            title="Forward 15s"
            onClick={() => controller.seekBy(15)}
          >
            +15s
          </button>
          <button
            type="button"
            className="tts-ctrl-btn"
            aria-label={`Playback speed ${state.rate}x`}
            title="Change playback speed"
            onClick={() => controller.cycleRate()}
          >
            {state.rate}×
          </button>
          <button
            type="button"
            className="tts-ctrl-btn"
            aria-label="Sleep timer"
            title="Cycle sleep timer"
            onClick={() => controller.cycleSleepTimer()}
          >
            {state.sleepTimerMinutes ? `☾ ${state.sleepTimerMinutes}m` : '☾ Off'}
          </button>
          <button
            type="button"
            className="tts-ctrl-btn close"
            aria-label="Stop and close audio player"
            title="Close player"
            onClick={() => controller.stop()}
          >
            ×
          </button>
        </div>
      </div>
    </aside>
  );
}

