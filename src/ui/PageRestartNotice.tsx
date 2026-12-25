import { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';

/** P1 (§L.61.4). */
export const PAGE_RESTART_NOTICE =
  'SanctissiMissa stopped unexpectedly and has reopened. If this happens when you press Listen, sound is not working in this copy of the app.';

/**
 * §L.61.2: one line after the application has reopened its page.
 * A line, not a window, menu or drawer: it takes no back layer.
 */
export default function PageRestartNotice() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!isTauri()) return;
    // The command answers true once only, so the answer is kept even if this effect is run twice.
    invoke<boolean>('page_restart_notice')
      .then(reopened => { if (reopened === true) setShown(true); })
      .catch(() => {});
  }, []);
  if (!shown) return null;
  return (
    <div className="page-restart-notice" role="alert">
      <span>{PAGE_RESTART_NOTICE}</span>
      <button type="button" onClick={() => setShown(false)}>Dismiss</button>
    </div>
  );
}
