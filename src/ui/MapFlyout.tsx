/**
 * Hover/focus flyout shared by the map strip and the full subway map:
 * what this stop is, the first words of the day's own text (dual-language,
 * Latin normative), and a brief description. Media renders here ONLY once a
 * real asset ships (decision 6: no placeholder surfaces in the app — the
 * production inventory lives in DOCS/MEDIA-PLAN.md, not on screen).
 */

import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { StationProper } from '../core/data/stationPropers.ts';
import type { Incipit } from '../core/data/stationIncipits.ts';

export interface FlyoutData {
  id?: string;
  title: string;
  subtitle: string;
  incipit: Incipit | null;
  propers?: StationProper[];
  about: string | null;
  x: number;
  y: number;
}

const WIDTH = 320;

export default function MapFlyout({ id, title, subtitle, incipit, propers, about, x, y }: FlyoutData) {
  const element = useRef<HTMLDivElement>(null);
  const width = Math.min(WIDTH, window.innerWidth - 16);
  const left = Math.max(8, Math.min(x, window.innerWidth - width - 8));
  const [top, setTop] = useState(y);
  useLayoutEffect(() => {
    const height = element.current?.getBoundingClientRect().height ?? 0;
    setTop(Math.max(8, Math.min(y, window.innerHeight - height - 8)));
  }, [x, y, title, subtitle, about, incipit, propers]);
  return createPortal(
    <div ref={element} id={id} className="map-flyout" role="tooltip" style={{ left, top, width }}>
      <div className="fly-title">{title}</div>
      <div className="fly-sub">{subtitle}</div>
      {!propers?.length && incipit && (incipit.la || incipit.en) && (
        <div className="fly-incipit">
          {incipit.la && <div className="la" lang="la">“{incipit.la}”</div>}
          {incipit.en ? (
            <div className="en" lang="en">“{incipit.en}”</div>
          ) : (
            <div className="en missing">English translation not yet in the corpus</div>
          )}
        </div>
      )}
      {propers?.length ? <div className="fly-propers">
        {propers.map(p => <div key={p.anchor} className="fly-incipit">
          <strong>{p.title}</strong>
          {p.latin && <div className="la" lang="la">{p.latin.length > 360 ? p.latin.slice(0, 360) + ' …' : p.latin}</div>}
          {p.english && <div className="en" lang="en">{p.english.length > 360 ? p.english.slice(0, 360) + ' …' : p.english}</div>}
        </div>)}
        <div className="fly-sub">Select the station to read its text.</div>
      </div> : null}
      {about && <div className="fly-about">{about}</div>}
    </div>, document.body
  );
}
