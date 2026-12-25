import { useState } from 'react';
import { type KokoroTtsController } from '../../core/tts/kokoroEngine.ts';
import { KOKORO_MODEL } from '../../core/tts/kokoroAssets.ts';
import { prefersFullModel } from '../../core/tts/nativeKokoro.ts';
import type { TtsPlaybackState } from '../../core/tts/types.ts';

interface Props {
  state: TtsPlaybackState;
  controller: KokoroTtsController;
}
interface FolderCard { title: string; text: string; choose: string; keep: string }

// DOCS/ARCHITECTURE.md §L.57.4: closed, exact wording (P1 to P10). The offer's
// own text (P1, P2, P3) comes from the controller as `statusNote`.
const HEAR = 'Hear this read aloud';
const GET = 'Get the voice and listen';
const NOT_NOW = 'Not now';
const KEEP_APP = 'Keep the voice in this app only';
const KEEP_BROWSER = 'Keep the voice in this browser only';
const CARD_ANDROID: FolderCard = { // P4
  title: HEAR,
  text: 'Our apps keep one voice on this device and share it, so it is only ever downloaded once. To look for it, Android asks you to allow one folder. It opens next: tap Use this folder, then Allow.',
  choose: 'Continue', keep: KEEP_APP,
};
const CARD_LOST: FolderCard = { // P6
  title: 'The shared voice can\'t be reached',
  text: 'The folder our apps share was moved or is no longer allowed. Allow it again: it opens next. Tap Use this folder, then Allow.',
  choose: 'Continue', keep: KEEP_APP,
};
const CARD_AGAIN: FolderCard = { // P7
  title: 'Allow the shared voice again',
  text: 'Your browser needs your OK again to use the voice folder you chose.',
  choose: 'Allow', keep: KEEP_BROWSER,
};
const CARD_WEB: FolderCard = { // P9
  title: 'Share the voice with our apps on this computer',
  text: 'Choose the folder our apps share. It is named mba.robin; make it if it isn\'t there.',
  choose: 'Choose folder', keep: KEEP_BROWSER,
};
// P8, the storage line.
const KEPT_SHARED = 'Kept in one place for all our apps on this device';
const KEPT_APP = 'Kept in this app only';
const KEPT_BROWSER = 'Kept in this browser only';

export default function VoiceGateCard({ state, controller }: Props) {
  const { modelStatus, modelProgress, statusNote, storageMode, locationState } = state;
  // P9 is shown only after "Share it with our other apps" (§L.57.2(1)).
  const [sharing, setSharing] = useState(false);
  const web = storageMode === 'web-origin-idb' || storageMode === 'browser-directory-shared';
  const kept = locationState === 'shared' ? KEPT_SHARED
    : locationState === 'private-chosen' || locationState === 'private-only' || (web && locationState === 'ask') ? (web ? KEPT_BROWSER : KEPT_APP)
    : null;
  const availability = state.modelAvailability === 'incompatible' ? ' · Incompatible' : state.modelAvailability === 'unavailable' ? ' · Unavailable' : '';
  const asking = modelStatus === 'awaiting-shared-folder' || locationState === 'lost';
  const folderCard = locationState === 'ask-again' ? CARD_AGAIN : locationState === 'lost' ? CARD_LOST : web ? CARD_WEB : CARD_ANDROID;
  const webShare = web && sharing && locationState !== 'shared' && modelStatus !== 'downloading';
  const folderCardShown = asking || webShare;
  // P4 alone has "Not now" beside "Continue", and keeps the private choice as a plain text button below.
  const first = !web && locationState === 'ask';
  const canShare = (locationState === 'private-chosen' || (web && locationState === 'ask')) && state.canChooseSharedFolder && modelStatus !== 'downloading';
  const keep = () => { setSharing(false); controller.usePrivateStorage(); };
  return (
    <>
      {modelStatus === 'awaiting-model-consent' && (
        <div className="voice-gate-card" role="region" aria-label="Voice download">
          <div className="voice-gate-copy"><strong>{HEAR}</strong><span>{statusNote}</span></div>
          <div className="voice-gate-actions">
            <button type="button" className="lib-btn primary" onClick={() => controller.approveModelDownload()}>{GET}</button>
            <button type="button" className="lib-btn" onClick={() => controller.declineModelDownload()}>{NOT_NOW}</button>
          </div>
        </div>
      )}
      {modelStatus === 'downloading' && (
        <div className="voice-gate-banner" role="status" aria-live="polite">
          <span className="voice-gate-title">{statusNote}</span>
          <progress value={modelProgress} max={1} aria-label="Voice download progress" />
        </div>
      )}
      {folderCardShown && (
        <div className="voice-gate-card" role="region" aria-label="Shared voice">
          <div className="voice-gate-copy"><strong>{folderCard.title}</strong><span>{folderCard.text}</span></div>
          <div className="voice-gate-actions">
            <button type="button" className="lib-btn primary" onClick={() => { setSharing(false); void controller.chooseSharedFolder(); }}>{folderCard.choose}</button>
            {first
              ? <button type="button" className="lib-btn" onClick={() => controller.declineModelDownload()}>{NOT_NOW}</button>
              : <button type="button" className="lib-btn" onClick={keep}>{folderCard.keep}</button>}
          </div>
          {first && <button type="button" className="voice-gate-text-button" onClick={keep}>{folderCard.keep}</button>}
        </div>
      )}
      {modelStatus === 'awaiting-cellular-consent' && (
        <div className="voice-gate-card" role="region" aria-label="Voice download">
          <div className="voice-gate-copy">
            <strong>Get the voice now ({controller.downloadMegabytes} MB)?</strong>
            <span>You're on mobile data or a metered connection.</span>
          </div>
          <div className="voice-gate-actions">
            <button type="button" className="lib-btn primary" onClick={() => controller.approveCellularDownload()}>Get it now</button>
            <button type="button" className="lib-btn" onClick={() => controller.deferUntilWifi()}>Wait for Wi-Fi</button>
          </div>
        </div>
      )}
      {statusNote && modelStatus !== 'downloading' && modelStatus !== 'awaiting-model-consent' && modelStatus !== 'awaiting-cellular-consent' &&
        <div className="voice-gate-banner" role={modelStatus === 'error' ? 'alert' : 'status'}>{statusNote}</div>}
      <details className="voice-gate-options">
        <summary>Voice options</summary>
        <label className="tts-mini-meta">Voice size <select value={state.selectedModelId} onChange={event => controller.selectModel(event.target.value)}>{controller.models.map(model => <option key={model.id} value={model.id}>{model.label}{state.modelSuffixes?.[model.id] ?? ''}</option>)}</select>{availability}</label>
        {state.selectedModelId === KOKORO_MODEL.id && prefersFullModel() && (
          <div className="tts-mini-meta">The larger voice reads faster on this device.</div>
        )}
        {kept && <div className="tts-mini-meta">{kept} · Approximate word timing
          {canShare &&
            <button type="button" className="lib-btn" onClick={() => { if (web) setSharing(true); else void controller.chooseSharedFolder(); }}>Share it with our other apps</button>}
        </div>}
      </details>
    </>
  );
}
