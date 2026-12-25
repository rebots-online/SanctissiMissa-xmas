import { useEffect, useRef } from 'react';
import { useBackLayer } from './backLayers.ts';
import type { MassReferenceArticle } from '../core/reference/massReference.ts';

interface Props {
  article: MassReferenceArticle | null;
  showOpenArticle: boolean;
  onOpenArticle: (id: string) => void;
  onClose: () => void;
}

/**
 * §L.44.2 — the one Ordinary Form / 1962 comparison dialog. Every entry
 * point (reader menu, station menus) opens this same dialog, and every word
 * in it comes from the article's own corpus record.
 */
export default function OrdinaryFormComparisonDialog({ article, showOpenArticle, onOpenArticle, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const backdropDown = useRef(false);
  useBackLayer('of-comparison', article !== null, onClose);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (article && !el.open) {
      restore.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      el.showModal();
    } else if (!article && el.open) {
      el.close();
      const back = restore.current;
      restore.current = null;
      if (back?.isConnected) back.focus({ preventScroll: true });
    }
  }, [article]);

  const outside = (e: { clientX: number; clientY: number }) => {
    const r = dialog.current?.getBoundingClientRect();
    return !!r && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };

  return (
    <dialog
      ref={dialog}
      className="of-compare-dialog"
      data-back-layer="of-comparison"
      aria-labelledby="of-compare-heading"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { backdropDown.current = outside(e); }}
      onClick={(e) => {
        const dismiss = backdropDown.current && outside(e);
        backdropDown.current = false;
        if (dismiss) onClose();
      }}
    >
      {article && (
        <>
          <button type="button" className="of-compare-close" aria-label="Close comparison" onClick={onClose}>×</button>
          <div className="of-compare-eyebrow">Mass Reference</div>
          <h2 id="of-compare-heading">Ordinary Form comparison</h2>
          <h3>{article.title}</h3>
          <div className="of-compare-latin">{article.latinTitle}</div>
          <h4>1962 Missal</h4>
          <p>{article.summary}</p>
          <h4>Ordinary Form</h4>
          <p>{article.ordinaryFormNote}</p>
          <a className="reference-of-link" href={article.ordinaryFormLink} target="_blank" rel="noopener noreferrer">
            Official Ordinary Form reference (GIRM / Vatican / USCCB) ↗
          </a>
          {showOpenArticle && (
            <button type="button" className="lib-btn primary" onClick={() => onOpenArticle(article.id)}>
              Open article in Mass Reference
            </button>
          )}
        </>
      )}
    </dialog>
  );
}
