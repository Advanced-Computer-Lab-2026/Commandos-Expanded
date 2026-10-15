import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
export default function Modal({ title, subtitle, children, onClose, busy = false, role = 'dialog', dismissOnBackdrop = false }) {
  const ref = useRef(null), titleId = useId();
  useEffect(() => {
    const dialog = ref.current, previous = document.activeElement;
    dialog.showModal();
    dialog.querySelector('[data-autofocus]')?.focus();
    return () => { dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className="admin-modal" role={role} aria-modal="true" aria-busy={busy} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }} onMouseDown={event => {
    if (!dismissOnBackdrop || busy || event.target !== event.currentTarget) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
  }}>
    <header className="modal-heading"><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="icon-button" aria-label="Close dialog" title="Close dialog" disabled={busy} onClick={onClose}><X size={20} /></button></header>
    {children}
  </dialog>;
}
