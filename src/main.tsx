import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import DiagnosticsWindow from './ui/DiagnosticsWindow.tsx';
import { installDiagnosticCapture } from './core/diagnostics/capture.ts';
import { applyTheme, readThemePreference, systemMode } from './core/theme/themes.ts';
import { initSelfApplyingUpdates } from './pwa/pwaUpdate.ts';
import './styles.css';
import './ui/library/library.css';

// Resolve cached appearance before the first React paint; App restores the sidecar later.
const startupTheme = readThemePreference(null);
applyTheme(startupTheme.family, startupTheme.mode === 'system' ? systemMode() : startupTheme.mode, startupTheme.glass);

installDiagnosticCapture();
initSelfApplyingUpdates();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <DiagnosticsWindow />
  </React.StrictMode>,
);
