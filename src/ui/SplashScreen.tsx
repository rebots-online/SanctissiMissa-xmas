import { useEffect, useState } from 'react';
import sourceVersion from '../../version.txt?raw';
import { APP_LINKS } from '../core/model/appLinks.ts';

interface SplashScreenProps {
  ready: boolean;
  onFinish: () => void;
  onOpenAbout: () => void;
}

function shouldSkipSplash(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return true;
  } catch {
    // ignore URL parse errors
  }
  return false;
}

export default function SplashScreen({ ready, onFinish, onOpenAbout }: SplashScreenProps) {
  const [minElapsed, setMinElapsed] = useState(() => shouldSkipSplash());
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (minElapsed) return;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const holdMs = reduced ? 350 : 1200;
    const timer = window.setTimeout(() => setMinElapsed(true), holdMs);
    return () => window.clearTimeout(timer);
  }, [minElapsed]);

  useEffect(() => {
    if (!ready || !minElapsed) return;
    if (shouldSkipSplash()) {
      onFinish();
      return;
    }
    setExiting(true);
    const fadeTimer = window.setTimeout(() => onFinish(), 360);
    return () => window.clearTimeout(fadeTimer);
  }, [ready, minElapsed, onFinish]);

  return (
    <div
      className={`sm-splash${exiting ? ' sm-splash-exit' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="SanctissiMissa loading screen"
      onClick={() => {
        if (ready) onFinish();
      }}
    >
      <div className="sm-splash-center">
        <svg
          className="sm-splash-chirho"
          viewBox="0 0 120 150"
          width="88"
          height="110"
          aria-hidden="true"
        >
          {/* Vertical Rho stem */}
          <line x1="60" y1="16" x2="60" y2="132" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
          {/* Rho loop */}
          <path
            d="M60 18 C84 18, 92 34, 92 50 C92 66, 82 78, 60 78"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          {/* Chi diagonal arms */}
          <line x1="34" y1="42" x2="86" y2="112" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
          <line x1="86" y1="42" x2="34" y2="112" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
          {/* Left Alpha pendant */}
          <polygon points="27,62 20,76 34,76" fill="currentColor" />
          {/* Right Omega pendant */}
          <path
            d="M86 76 L88 64 C88 60, 98 60, 98 64 L100 76 Z"
            fill="currentColor"
          />
        </svg>

        <h1 className="sm-splash-title">SANCTISSIMISSA</h1>
        <div className="sm-splash-subtitle">MISSALE ROMANUM</div>

        <div className="sm-splash-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>

      <div className="sm-splash-footer" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="sm-splash-about-btn"
          onClick={onOpenAbout}
        >
          <span className="sm-splash-about-ico" aria-hidden="true">i</span>
          <span>About</span>
        </button>
        <div className="sm-splash-motto">AD MAJOREM GLORIAM DEI</div>
        <div className="sm-splash-copyright">
          Copyright © 2026 Robin L. M. Cheung, MBA. All rights reserved. · v{sourceVersion.trim()}
          <br />
          {APP_LINKS.sourceCodeLabel}
        </div>
      </div>
    </div>
  );
}
