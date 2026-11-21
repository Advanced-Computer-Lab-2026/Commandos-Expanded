import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
// Window patterns: shadcn Dialog / Sheet and Atlassian's larger task dialogs.
// Native dialogs retain top-layer stacking, focus trapping and inert backgrounds.
export default function Modal({ title, subtitle, children, onClose, busy = false, role = 'dialog', showClose = true, bare = false, variant = 'dialog', footer }) {
  const ref = useRef(null), titleId = useId(), descriptionId = useId();
  useEffect(() => {
    const dialog = ref.current, previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('[data-autofocus]')?.focus();
    return () => { dialog.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={ref} className="admin-modal window-surface" data-window={role === 'alertdialog' ? 'dialog' : variant} role={role} aria-modal="true" aria-busy={busy} aria-labelledby={titleId} aria-describedby={subtitle ? descriptionId : undefined} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="window-frame">
      <header className={`modal-heading window-heading${bare ? ' sr-only' : ''}`}><div><h2 id={titleId}>{title}</h2>{subtitle && <p id={descriptionId}>{subtitle}</p>}</div>{(showClose || variant === 'sheet') && <button type="button" className="icon-button" aria-label="Close dialog" title="Close" disabled={busy} onClick={onClose}><X size={20} aria-hidden="true" /></button>}</header>
      <div className="window-content">{children}</div>
      {footer && <footer className="modal-actions window-footer">{footer}</footer>}
    </div>
  </dialog>;
}
