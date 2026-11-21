import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { FilterContext } from './filterContext';

export default function FilterToolbar({ search, filterCount = 0, children, onClear }) {
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState([]);
  const [quickTarget, setQuickTarget] = useState(null);
  const [extraTarget, setExtraTarget] = useState(null);
  const [revision, setRevision] = useState(0);
  const [resetVersion, setResetVersion] = useState(0);
  const source = useRef(null);
  const toggle = useRef(null);
  const panelId = useId();
  const register = useCallback(id => {
    setFields(current => current.includes(id) ? current : [...current, id]);
    return () => setFields(current => current.filter(value => value !== id));
  }, []);
  const changed = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!revision) return;
    // Submit after controlled filter state has committed; existing validation and
    // query/pagination handlers remain the source of truth.
    const timer = setTimeout(() => source.current?.querySelectorAll('form').forEach(form => form.requestSubmit()), 0);
    return () => clearTimeout(timer);
  }, [revision]);
  const context = useMemo(() => ({ register, fields, quickTarget, extraTarget, changed }), [register, fields, quickTarget, extraTarget, changed]);
  return <FilterContext.Provider value={context}>
    <div className={`filter-toolbar automatic-filter-toolbar${open && fields.length > 3 ? ' is-open' : ''}`}>
      <div className="filter-toolbar-row">
        {search}
        <div className="filter-toolbar-quick" ref={setQuickTarget} />
        {fields.length > 3 && <button ref={toggle} type="button" className="filter-toolbar-toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
          <SlidersHorizontal size={16} aria-hidden="true" />All filters
          {filterCount > 0 && <span className="portal-filter-count">{filterCount}<span className="sr-only"> active</span></span>}
        </button>}
        {onClear && filterCount > 0 && <button type="button" className="text-button filter-clear-all" onClick={() => { setRevision(0); onClear(); setResetVersion(value => value + 1); quickTarget?.parentElement.querySelector('input[type="search"]')?.focus(); }}>Clear all filters</button>}
      </div>
      <aside id={panelId} className="filter-toolbar-side-panel" hidden={!open || fields.length <= 3} aria-label="Additional filters">
        <div className="filter-side-heading"><h2>All filters</h2><button type="button" className="icon-button" aria-label="Close filters" onClick={() => { setOpen(false); toggle.current?.focus(); }}><X size={18} /></button></div>
        <div ref={setExtraTarget} className="filter-toolbar-extra" />
      </aside>
      <div key={resetVersion} ref={source} className="filter-toolbar-source" onChangeCapture={event => { if (event.target.type !== 'search') changed(); }}>{children}</div>
    </div>
  </FilterContext.Provider>;
}
