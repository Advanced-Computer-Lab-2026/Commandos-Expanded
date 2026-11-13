import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

// A nonmodal inspector keeps the worklist usable. Forms/decisions retain modal focus.
export default function RecordInspector({ title, subtitle, children, onClose }) {
  const titleId = useId();
  const close = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    close.current?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  return <aside className="portal-record-inspector" aria-labelledby={titleId} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
    <header><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button ref={close} type="button" className="icon-button" aria-label="Close inspector" onClick={onClose}><X size={18} /></button></header>
    <div className="portal-inspector-body">{children}</div>
  </aside>;
}
