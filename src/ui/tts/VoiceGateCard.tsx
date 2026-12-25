import { KOKORO_MODEL_ESTIMATED_MB } from '../../core/tts/meteredGate.ts';
import type { KokoroTtsController } from '../../core/tts/kokoroEngine.ts';
import type { TtsVoiceModelStatus } from '../../core/tts/types.ts';

interface Props {
  modelStatus: TtsVoiceModelStatus;
  controller: KokoroTtsController;
}

export default function VoiceGateCard({ modelStatus, controller }: Props) {
  if (modelStatus === 'downloading') {
    return (
      <div className="voice-gate-banner" role="status" aria-live="polite">
        <span className="voice-gate-title">Loading Kokoro-82M voice in the background…</span>
        <div className="voice-gate-bar">
          <div className="voice-gate-indeterminate" />
        </div>
      </div>
    );
  }

  if (modelStatus !== 'awaiting-cellular-consent') return null;

  return (
    <div className="voice-gate-card" role="region" aria-label="On-device voice download">
      <div className="voice-gate-copy">
        <strong>Download Kokoro-82M English voice (~{KOKORO_MODEL_ESTIMATED_MB} MB)?</strong>
        <span>
          Metered connection detected. Stored once in <code>mba.robin</code> shared storage for all your apps.
        </span>
      </div>
      <div className="voice-gate-actions">
        <button type="button" className="lib-btn primary" onClick={() => controller.approveCellularDownload()}>
          Download now
        </button>
        <button type="button" className="lib-btn" onClick={() => controller.deferUntilWifi()}>
          Wait for Wi-Fi
        </button>
      </div>
    </div>
  );
}
