import { useId, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';

// The filter dialog stays mounted while closed so chosen draft values survive.
export default function FilterToolbar({ search, filterCount = 0, children, onOpen }) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef(null);
  const panelId = useId();
  const headingId = useId();
  const toggle = () => {
    if (dialogRef.current?.open) dialogRef.current.close();
    else { onOpen?.(); dialogRef.current?.showModal(); setOpen(true); }
  };
  return <div className={`filter-toolbar${open ? ' is-open' : ''}`}>
    <div className="filter-toolbar-row">
      {search}
      <button type="button" className="filter-toolbar-toggle" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        <SlidersHorizontal size={16} aria-hidden="true" />
        <span>Filters</span>
        {filterCount > 0 && <span className="portal-filter-count">{filterCount}<span className="sr-only"> active</span></span>}
      </button>
    </div>
    <dialog ref={dialogRef} className="filter-toolbar-dialog" aria-labelledby={headingId} onClose={() => setOpen(false)} onSubmit={() => dialogRef.current?.close()}>
      <header className="filter-toolbar-dialog-heading"><h2 id={headingId}>Filters</h2><button type="button" className="icon-button" aria-label="Close filters" onClick={() => dialogRef.current?.close()}><X size={20} aria-hidden="true" /></button></header>
      <div id={panelId} className="filter-toolbar-dialog-body">{children}</div>
    </dialog>
  </div>;
}
