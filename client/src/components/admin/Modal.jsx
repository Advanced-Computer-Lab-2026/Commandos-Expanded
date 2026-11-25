import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
export default function Modal({ title, subtitle, children, onClose, busy = false, role = 'dialog', showClose = true, bare = false, hideHeadingText = false }) {
  const ref = useRef(null), titleId = useId();
  useEffect(() => {
    const dialog = ref.current, previous = document.activeElement;
    dialog.showModal();
    dialog.querySelector('[data-autofocus]')?.focus();
    return () => { dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className="admin-modal" role={role} aria-modal="true" aria-busy={busy} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className={`modal-heading${bare ? ' sr-only' : ''}${hideHeadingText ? ' modal-heading--icon-only' : ''}`}><div className={hideHeadingText ? 'sr-only' : undefined}><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{showClose && <button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={20} /></button>}</header>
    {children}
  </dialog>;
}
