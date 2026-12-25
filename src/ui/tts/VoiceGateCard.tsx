import { megabytes, type KokoroTtsController } from '../../core/tts/kokoroEngine.ts';
import { KOKORO_MODEL, KOKORO_FULL_ASSET } from '../../core/tts/kokoroAssets.ts';
import { prefersFullModel } from '../../core/tts/nativeKokoro.ts';
import type { TtsPlaybackState } from '../../core/tts/types.ts';

interface Props {
  state: TtsPlaybackState;
  controller: KokoroTtsController;
}
interface FolderCard { title: string; text: string; choose: string; keep: string }

// DOCS/ARCHITECTURE.md §L.49.8: closed, exact wording (S1, S2, S4, S5).
const KEEP_APP = 'Keep it in this app only';
const KEEP_BROWSER = 'Keep it in this browser only';
const CARD_ANDROID: FolderCard = {
  title: 'Look in the shared folder first',
  text: 'Another app may already have put this voice on your device. Open Documents, choose the mba.robin folder (make it if it is not there), then tap Use this folder.',
  choose: 'Choose folder', keep: KEEP_APP,
};
const CARD_WEB: FolderCard = {
  title: 'Look in the shared folder first',
  text: 'Another app may already have put this voice on this computer. Choose the mba.robin folder (make it if it is not there).',
  choose: 'Choose folder', keep: KEEP_BROWSER,
};
const CARD_AGAIN: FolderCard = {
  title: 'Allow the shared folder again',
  text: 'The browser needs your permission again to read mba.robin.',
  choose: 'Allow', keep: KEEP_BROWSER,
};
const CARD_LOST: FolderCard = {
  title: 'The shared folder is no longer available',
  text: 'mba.robin was moved, renamed or its permission was removed. Choose it again.',
  choose: 'Choose folder', keep: KEEP_APP,
};

export default function VoiceGateCard({ state, controller }: Props) {
  const { modelStatus, modelProgress, statusNote, storageMode, locationState } = state;
  const web = storageMode === 'web-origin-idb' || storageMode === 'browser-directory-shared';
  // S11 storage line.
  const storage = locationState === 'shared' ? 'Shared folder: mba.robin'
    : locationState === 'private-chosen' || locationState === 'private-only' ? (web ? 'This browser only (not shared)' : 'This app only (not shared)')
    : null;
  const chosen = controller.models.find(model => model.id === state.selectedModelId);
  const availability = state.modelAvailability === 'incompatible' ? ' · Incompatible' : state.modelAvailability === 'unavailable' ? ' · Unavailable' : '';
  const folderCardShown = modelStatus === 'awaiting-shared-folder' || locationState === 'lost';
  const folderCard = locationState === 'ask-again' ? CARD_AGAIN : locationState === 'lost' ? CARD_LOST : web ? CARD_WEB : CARD_ANDROID;
  return (
    <>
      <label className="tts-mini-meta">On-device audio model <select value={state.selectedModelId} onChange={event => controller.selectModel(event.target.value)}>{controller.models.map(model => <option key={model.id} value={model.id}>{model.label}{state.modelSuffixes?.[model.id] ?? ''}</option>)}</select>{availability}</label>
      {state.selectedModelId === KOKORO_MODEL.id && prefersFullModel() && (
        <div className="tts-mini-meta">The full voice file ({megabytes(KOKORO_FULL_ASSET.byteLength)} MB) is faster on this device. Choose it in the list above.</div>
      )}
      {modelStatus === 'awaiting-model-consent' && (
        <div className="voice-gate-card" role="region" aria-label="Model download">
          <div className="voice-gate-copy"><strong>{chosen?.label} is not on this device yet</strong><span>{statusNote}</span></div>
          <button type="button" className="lib-btn primary" onClick={() => controller.approveModelDownload()}>Download</button>
        </div>
      )}
      {modelStatus === 'downloading' && (
        <div className="voice-gate-banner" role="status" aria-live="polite">
          <span className="voice-gate-title">{statusNote}</span>
          <progress value={modelProgress} max={1} aria-label="Kokoro download progress" />
        </div>
      )}
      {folderCardShown && (
        <div className="voice-gate-card" role="region" aria-label="Shared folder">
          <div className="voice-gate-copy"><strong>{folderCard.title}</strong><span>{folderCard.text}</span></div>
          <div className="voice-gate-actions">
            <button type="button" className="lib-btn primary" onClick={() => void controller.chooseSharedFolder()}>{folderCard.choose}</button>
            <button type="button" className="lib-btn" onClick={() => controller.usePrivateStorage()}>{folderCard.keep}</button>
          </div>
        </div>
      )}
      {modelStatus === 'awaiting-cellular-consent' && (
        <div className="voice-gate-card" role="region" aria-label="On-device voice download">
          <div className="voice-gate-copy">
            <strong>Download {chosen?.label ?? KOKORO_MODEL.label} (~{controller.downloadMegabytes} MB)?</strong>
            <span>Metered network detected. {storage}</span>
          </div>
          <div className="voice-gate-actions">
            <button type="button" className="lib-btn primary" onClick={() => controller.approveCellularDownload()}>Download now</button>
            <button type="button" className="lib-btn" onClick={() => controller.deferUntilWifi()}>Wait for Wi-Fi</button>
          </div>
        </div>
      )}
      {statusNote && modelStatus !== 'downloading' && modelStatus !== 'awaiting-model-consent' && modelStatus !== 'awaiting-cellular-consent' &&
        <div className="voice-gate-banner" role={modelStatus === 'error' ? 'alert' : 'status'}>{statusNote}</div>}
      {storage && <div className="tts-mini-meta">{storage} · Approximate word timing
        {locationState === 'private-chosen' && state.canChooseSharedFolder && modelStatus !== 'downloading' &&
          <button type="button" className="lib-btn" onClick={() => void controller.chooseSharedFolder()}>Use shared folder</button>}
      </div>}
    </>
  );
}
