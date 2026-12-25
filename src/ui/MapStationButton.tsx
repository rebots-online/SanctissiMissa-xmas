import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Station } from '../core/model/massOrdo.ts';
import type { StationProper } from '../core/data/stationPropers.ts';
import type { Incipit } from '../core/data/stationIncipits.ts';
import { STATION_INFO } from '../core/model/stationLore.ts';
import { articleForStation } from '../core/reference/massReference.ts';
import { useMapInteraction, type MapAction } from './MapInteraction.tsx';

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  station: Station;
  active: boolean;
  incipit: Incipit | null;
  propers?: StationProper[];
  suppressTip?: boolean;
  referenceMode?: boolean;
  onStation: (station: Station) => void;
  onReference: (id: string) => void;
  onCompare: (articleId: string) => void;
  children: ReactNode;
}

/** Reader navigation and educational destinations share the same station identity. */
export default function MapStationButton({ station, active, incipit, propers, suppressTip, referenceMode = false, onStation, onReference, onCompare, children, ...props }: Props) {
  const article = articleForStation(station.id);
  const actions: MapAction[] = [];
  if (active && !referenceMode) actions.push({ label: 'Read the Mass', run: () => onStation(station) });
  if (article) actions.push({ label: 'Mass Reference', run: () => onReference(article.id) });
  if (article) actions.push({ label: 'Compare with Ordinary Form', run: () => onCompare(article.id) });
  const ui = useMapInteraction({
    title: station.latin,
    subtitle: station.english + (station.note ? ' — ' + station.note : ''),
    incipit, propers,
    about: STATION_INFO[station.id]?.about ?? article?.summary ?? null,
  }, actions, () => { if (active && !referenceMode) onStation(station); else if (article) onReference(article.id); }, suppressTip);
  return <>
    <button type="button" {...props} {...ui.handlers} ref={ui.trigger}>{children}</button>
    {ui.layers}
  </>;
}
