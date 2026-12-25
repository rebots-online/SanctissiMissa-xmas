import { useState } from 'react';
import type { LibraryStore } from '../../core/library/store.ts';
import type { LibraryBookmark } from '../../core/library/types.ts';

interface Props {
  editionId: string;
  currentSectionId: string;
  currentSectionTitle: string;
  store: LibraryStore;
  bookmarks: LibraryBookmark[];
  onJumpSection: (sectionId: string, blockId?: string) => void;
  onChanged: () => void;
}

export default function StudyTools({
  editionId,
  currentSectionId,
  currentSectionTitle,
  store,
  bookmarks,
  onJumpSection,
  onChanged,
}: Props) {
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const addBookmark = async () => {
    setBusy(true);
    try {
      await store.addBookmark({
        editionId,
        sectionId: currentSectionId,
        label: label.trim() || currentSectionTitle,
        excerpt: currentSectionTitle,
      });
      setLabel('');
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="notebook-panel" className="lib-panel">
      <div className="lib-panel-head">
        <h4>Bookmarks &amp; Study Notebook</h4>
        <span className="lib-count">{bookmarks.length}</span>
      </div>
      <div className="lib-bookmark-form">
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Bookmark label for this section…"
          aria-label="Bookmark label"
        />
        <button type="button" className="lib-btn primary" disabled={busy} onClick={() => void addBookmark()}>
          Bookmark
        </button>
      </div>
      {bookmarks.length === 0 ? (
        <p className="lib-empty-note">No bookmarks yet in this edition. Select text in the reader to highlight or add margin notes.</p>
      ) : (
        <ul className="lib-bookmark-list">
          {bookmarks.map((bm) => (
            <li key={bm.id} className="lib-bookmark-item">
              <button type="button" className="lib-link-btn" onClick={() => onJumpSection(bm.sectionId, bm.blockId)}>
                <strong>{bm.label}</strong>
                <span>{bm.excerpt}</span>
              </button>
              <button
                type="button"
                className="lib-icon-btn"
                title="Remove bookmark"
                aria-label={`Remove bookmark ${bm.label}`}
                onClick={() => void store.removeBookmark(bm.id).then(onChanged)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
