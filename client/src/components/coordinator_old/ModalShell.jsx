import { useEffect, useId, useRef, useState } from 'react';
import * as s from './advisorModalStyles';

/*
 * Shared frame for the advisor modals: backdrop, titled card, Escape / backdrop-click to close, and focus handling.
 * While `busy` (a request is in flight) every dismissal path is disabled so the user cannot walk away from a half-sent action.
 */
export default function ModalShell({ title, onClose, busy = false, role = 'dialog', children }) {
  const titleId = useId();
  const cardRef = useRef(null);
  // Captured during the first render, before focus moves into the dialog.
  const [opener] = useState(() => document.activeElement);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  // Focus the element marked data-autofocus (else the dialog itself) and give focus back to the opener on close.
  // Done here rather than with the autoFocus attribute so it also survives StrictMode's double-run of effects.
  useEffect(() => {
    (cardRef.current?.querySelector('[data-autofocus]') ?? cardRef.current)?.focus();
    return () => opener?.focus?.();
  }, [opener]);

  return (
    <div
      style={s.overlay}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div ref={cardRef} style={s.card} role={role} aria-modal="true" aria-labelledby={titleId} aria-busy={busy} tabIndex={-1}>
        <h2 id={titleId} style={s.title}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
