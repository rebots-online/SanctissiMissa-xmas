import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { LiturgicalExplanation } from '../core/liturgy/reEdification.ts';
import './GloriaOmission.css';

export interface LiturgicalExplanationProps {
  explanation: LiturgicalExplanation;
  className?: string;
  variant?: 'reader' | 'map' | 'strip' | 'picker';
  onReadAnchor?: (anchor: string) => void;
}

/** An independent teaching control, not a station navigation button. */
export default function LiturgicalExplanationControl({ explanation, className = '', variant = 'reader', onReadAnchor }: LiturgicalExplanationProps) {
  const headingId = useId();
  const reasonId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const omitted = explanation.state === 'omitted';

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`gloria-omission gloria-omission--${variant} liturgical-explanation--${explanation.state} ${className}`}
        aria-label={`${explanation.label}${omitted ? ' omitted' : ''}. ${explanation.message} Read the rule.`}
        aria-haspopup="dialog"
        title={explanation.message}
        onClick={(event) => {
          event.stopPropagation();
          if (dialog.current && !dialog.current.open) dialog.current.showModal();
        }}
      >
        {omitted && <span className="gloria-omission-glyph" aria-hidden="true">⊘</span>}
        <span className="gloria-omission-label">{explanation.label}</span>
        <span className="gloria-omission-reason" lang="en">{explanation.message}</span>
      </button>
      {typeof document !== 'undefined' && createPortal(
        <dialog
          ref={dialog}
          className="gloria-omission-dialog"
          aria-labelledby={headingId}
          aria-describedby={reasonId}
          onClose={(event) => {
            event.stopPropagation();
            trigger.current?.focus({ preventScroll: true });
          }}
          onCancel={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onMouseUp={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerMove={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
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
