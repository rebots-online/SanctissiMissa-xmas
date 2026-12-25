import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBackLayer } from './backLayers.ts';
import { useMapInteraction, type MapAction } from './MapInteraction.tsx';
import type { LiturgicalExplanation } from '../core/liturgy/reEdification.ts';
import './GloriaOmission.css';

export interface LiturgicalExplanationProps {
  explanation: LiturgicalExplanation;
  className?: string;
  variant?: 'reader' | 'map' | 'strip' | 'picker';
  onReadAnchor?: (anchor: string) => void;
  onReference?: () => void;
  onCompare?: () => void;
}

/** An independent teaching control, not a station navigation button. */
export default function LiturgicalExplanationControl({ explanation, className = '', variant = 'reader', onReadAnchor, onReference, onCompare }: LiturgicalExplanationProps) {
  const headingId = useId();
  const reasonId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const omitted = explanation.state === 'omitted';
  const backdropDown = useRef(false);
  const [isOpen, setIsOpen] = useState(false);
  const open = () => {
    if (!dialog.current || dialog.current.open) return;
    dialog.current.showModal();
    setIsOpen(true);
  };
  useBackLayer('explanation', isOpen, () => dialog.current?.close());
  const actions: MapAction[] = [{ label: 'Read explanation', run: open }];
  if (onReadAnchor) actions.push({ label: 'Read the Mass', run: () => onReadAnchor(explanation.anchor) });
  if (onReference) actions.push({ label: 'Mass Reference', run: onReference });
  if (onReference && onCompare) actions.push({ label: 'Compare with Ordinary Form', run: onCompare });
  const ui = useMapInteraction({
    title: explanation.label, subtitle: explanation.message, incipit: null,
    about: explanation.significance,
  }, actions, open);
  const outside = (e: { clientX: number; clientY: number }) => {
    const r = dialog.current?.getBoundingClientRect();
    return !!r && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };

  return (
    <>
      <button
        ref={ui.trigger}
        {...ui.handlers}
        type="button"
        className={`gloria-omission gloria-omission--${variant} liturgical-explanation--${explanation.state} ${className}`}
        aria-label={`${explanation.label}${omitted ? ' omitted' : ''}. ${explanation.message} Read the rule.`}
        aria-haspopup="dialog"
      >
        {omitted && <span className="gloria-omission-glyph" aria-hidden="true">⊘</span>}
        <span className="gloria-omission-label">{explanation.label}{omitted ? ' omitted' : ''}</span>
        <span className="gloria-omission-reason" lang="en">{explanation.message}</span>
      </button>
      {ui.layers}
      {typeof document !== 'undefined' && createPortal(
        <dialog
          ref={dialog}
          className="gloria-omission-dialog"
          data-back-layer="explanation"
          aria-labelledby={headingId}
          aria-describedby={reasonId}
          onClose={(event) => {
            event.stopPropagation();
            setIsOpen(false);
            ui.trigger.current?.focus({ preventScroll: true });
            ui.hide();
          }}
          onCancel={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            if (backdropDown.current && outside(event)) dialog.current?.close();
            backdropDown.current = false;
          }}
          onMouseUp={(event) => event.stopPropagation()}
          onPointerDown={(event) => {
            event.stopPropagation();
            backdropDown.current = outside(event);
          }}
          onPointerMove={(event) => event.stopPropagation()}
          onPointerUp={(event) => {
            event.stopPropagation();
            if (!outside(event)) backdropDown.current = false;
          }}
          onPointerCancel={() => { backdropDown.current = false; }}
          onPointerOver={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.stopPropagation()}
        >
          <header className="gloria-omission-dialog-head">
            <h2 id={headingId}>{omitted ? `Why is the ${explanation.label} omitted?` : explanation.label}</h2>
            <button type="button" onClick={() => dialog.current?.close()}>Close</button>
          </header>
          <div id={reasonId} className="gloria-omission-today">
            <strong>This Mass</strong>
            <p>{explanation.message}</p>
          </div>
          <h3>The general rule (1962 Roman Missal)</h3>
          <p>{explanation.rule}</p>
          <h3>What this means</h3>
          <p>{explanation.significance}</p>
          <p className="gloria-omission-scope">This explanation concerns the Mass selected in the app. Special celebrations and votive formularies outside that selection may have different rubrics.</p>
          <p className="gloria-omission-scope"><strong>Reference:</strong> {explanation.reference}</p>
          {explanation.topic === 'alleluia' && onReadAnchor && (
            <button type="button" onClick={() => {
              dialog.current?.close();
              onReadAnchor(explanation.anchor);
            }}>Read the Tract</button>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}
