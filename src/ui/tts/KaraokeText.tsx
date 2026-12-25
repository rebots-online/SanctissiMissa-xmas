import { useEffect, useRef } from 'react';
import type { KaraokeHighlightRange } from '../../core/tts/types.ts';

interface Props {
  text: string;
  activeRange?: KaraokeHighlightRange | null;
  className?: string;
}

/**
 * Standalone karaoke-highlighted English text block for surfaces outside
 * `SectionReader` (such as callouts or preview cards).
 */
export default function KaraokeText({ text, activeRange, className }: Props) {
  const activeRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (activeRange && activeRef.current && typeof activeRef.current.scrollIntoView === 'function') {
      activeRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeRange]);

  const lines = text.split('\n');
  return (
    <div className={className} lang="en">
      {lines.map((line, idx) => {
        const hit = activeRange && activeRange.line === idx;
        if (!hit) {
          return (
            <p key={idx} data-line={idx}>
              {line}
            </p>
          );
        }
        return (
          <p key={idx} data-line={idx}>
            {line.slice(0, activeRange.start)}
            <mark ref={activeRef} className="karaoke-word active" data-karaoke="active">
              {line.slice(activeRange.start, activeRange.end)}
            </mark>
            {line.slice(activeRange.end)}
          </p>
        );
      })}
    </div>
  );
}
