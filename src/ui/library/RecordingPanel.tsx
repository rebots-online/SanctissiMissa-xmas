import { useEffect, useState } from 'react';
import type { LibraryMediaBackend } from '../../core/library/media.ts';
import type { RecordingController } from '../../core/library/recording.ts';
import type { LibraryRecordingMeta } from '../../core/library/types.ts';

interface Props {
  editionId: string;
  currentSectionId: string;
  currentSectionTitle: string;
  controller: RecordingController;
  media: LibraryMediaBackend;
  recordings: LibraryRecordingMeta[];
  onChanged: () => void;
}

export default function RecordingPanel({
  editionId,
  currentSectionId,
  currentSectionTitle,
  controller,
  media,
  recordings,
  onChanged,
}: Props) {
  const [recording, setRecording] = useState(false);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    return () => {
      for (const u of Object.values(audioUrls)) URL.revokeObjectURL(u);
    };
  }, [audioUrls]);

  const toggleRecord = async () => {
    setError(null);
    if (!recording) {
      try {
        await controller.startRecording();
        setRecording(true);
      } catch (err) {
        setError((err as Error).message);
      }
      return;
    }
    try {
      await controller.stopAndSave({
        editionId,
        sectionId: currentSectionId,
        title: title.trim() || `Memo — ${currentSectionTitle}`,
      });
      setRecording(false);
      setTitle('');
      onChanged();
    } catch (err) {
      setRecording(false);
      setError((err as Error).message);
    }
  };

  const loadAudio = async (id: string) => {
    if (audioUrls[id]) return;
    const blob = await media.getRecordingBlob(id);
    if (!blob) {
      setError('Audio memo bytes are not present on this device.');
      return;
    }
    const url = URL.createObjectURL(blob);
    setAudioUrls((prev) => ({ ...prev, [id]: url }));
  };

  return (
    <div id="recording-panel" className="lib-panel">
      <div className="lib-panel-head">
        <h4>Local Voice Memos</h4>
        <span className="lib-count">{recordings.length}</span>
      </div>
      <p className="lib-panel-caption">Stored strictly on this device — never uploaded.</p>
      <div className="lib-bookmark-form">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Voice memo title…"
          aria-label="Voice memo title"
          disabled={recording}
        />
        <button
          type="button"
          className={`lib-btn ${recording ? 'danger' : 'primary'}`}
          disabled={!controller.isSupported() && !recording}
          onClick={() => void toggleRecord()}
        >
          {recording ? 'Stop & save' : 'Record memo'}
        </button>
      </div>
      {!controller.isSupported() && (
        <p className="lib-empty-note">Microphone capture is unavailable in this browser environment.</p>
      )}
      {error && <p className="lib-error-note">{error}</p>}
      {recordings.length > 0 && (
        <ul className="lib-recording-list">
          {recordings.map((rec) => (
            <li key={rec.id} className="lib-recording-item">
              <div className="lib-recording-meta">
                <strong>{rec.title}</strong>
                <span>{rec.durationSec}s · {(rec.byteLength / 1024).toFixed(1)} KB</span>
              </div>
              <div className="lib-recording-actions">
                {audioUrls[rec.id] ? (
                  <audio controls src={audioUrls[rec.id]} />
                ) : (
                  <button type="button" className="lib-btn" onClick={() => void loadAudio(rec.id)}>
                    Play
                  </button>
                )}
                <button
                  type="button"
                  className="lib-icon-btn"
                  title="Delete voice memo"
                  aria-label={`Delete voice memo ${rec.title}`}
                  onClick={() => void controller.deleteRecording(rec.id).then(onChanged)}
                >
                  ×
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
