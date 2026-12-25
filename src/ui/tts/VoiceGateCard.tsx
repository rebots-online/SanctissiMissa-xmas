import { KOKORO_MODEL_ESTIMATED_MB } from '../../core/tts/meteredGate.ts';
import type { KokoroTtsController } from '../../core/tts/kokoroEngine.ts';
import type { TtsPlaybackState } from '../../core/tts/types.ts';

interface Props {
  state: TtsPlaybackState;
  controller: KokoroTtsController;
}
export default function VoiceGateCard({ state, controller }: Props) {
  const { modelStatus, modelProgress, statusNote, storageMode } = state;
  const storage = storageMode === 'android-saf-shared' || storageMode === 'desktop-org-shared' || storageMode === 'browser-directory-shared' ? 'mba.robin shared storage' :
    storageMode === 'web-origin-idb' ? 'This browser origin only' : storageMode === 'app-private-fallback' ? 'Private app storage (not shared)' : null;
  const chosen = controller.models.find(model => model.id === state.selectedModelId);
  const availability = { checking: 'Checking local files', installed: 'Verified installed', available: 'Download required', incompatible: 'Incompatible', permission: 'Storage permission required', unavailable: 'Unavailable' }[state.modelAvailability];
  return (
    <>
      <label className="tts-mini-meta">On-device audio model <select value={state.selectedModelId} onChange={event => controller.selectModel(event.target.value)}>{controller.models.map(model => <option key={model.id} value={model.id}>{model.label}</option>)}</select> · {availability}</label>
      {modelStatus === 'awaiting-model-consent' && (
        <div className="voice-gate-card" role="region" aria-label="Model download">
          <div className="voice-gate-copy"><strong>{chosen?.label}</strong><span>{statusNote}</span></div>
          <button type="button" className="lib-btn primary" onClick={() => controller.approveModelDownload()}>Download missing files</button>
        </div>
      )}
      {modelStatus === 'downloading' && (
        <div className="voice-gate-banner" role="status" aria-live="polite">
          <span className="voice-gate-title">{statusNote}</span>
          <progress value={modelProgress} max={1} aria-label="Kokoro download progress" />
        </div>
      )}
      {modelStatus === 'awaiting-shared-folder' && (
        <div className="voice-gate-card" role="region" aria-label="Kokoro shared storage">
          <div className="voice-gate-copy"><strong>Choose the shared mba.robin folder</strong><span>{statusNote}</span></div>
          <div className="voice-gate-actions">
            <button type="button" className="lib-btn primary" onClick={() => void controller.chooseSharedFolder()}>Choose folder</button>
            <button type="button" className="lib-btn" onClick={() => controller.usePrivateStorage()}>{storageMode === 'web-origin-idb' ? 'Use browser storage instead' : 'Use private storage instead'}</button>
          </div>
        </div>
      )}
      {modelStatus === 'awaiting-cellular-consent' && (
        <div className="voice-gate-card" role="region" aria-label="On-device voice download">
          <div className="voice-gate-copy">
            <strong>Download Kokoro-82M English voice (~{KOKORO_MODEL_ESTIMATED_MB} MB)?</strong>
            <span>Metered network detected. {storage}</span>
          </div>
          <div className="voice-gate-actions">
            <button type="button" className="lib-btn primary" onClick={() => controller.approveCellularDownload()}>Download now</button>
            <button type="button" className="lib-btn" onClick={() => controller.deferUntilWifi()}>Wait for Wi-Fi</button>
          </div>
        </div>
      )}
      {statusNote && modelStatus !== 'downloading' && modelStatus !== 'awaiting-model-consent' && modelStatus !== 'awaiting-cellular-consent' && modelStatus !== 'awaiting-shared-folder' &&
        <div className="voice-gate-banner" role={modelStatus === 'error' ? 'alert' : 'status'}>{statusNote}</div>}
      {storage && <div className="tts-mini-meta">{storage} · Approximate word timing
        {state.canChooseSharedFolder && (storageMode === 'app-private-fallback' || storageMode === 'web-origin-idb') && modelStatus !== 'awaiting-shared-folder' && modelStatus !== 'downloading' &&
          <button type="button" className="lib-btn" onClick={() => void controller.chooseSharedFolder()}>Choose shared folder</button>}
      </div>}
    </>
  );
}
