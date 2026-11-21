import { useId, useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';

// Search box with the Filters button on its right; the filter fields drop down from the button inside the same card.
// The panel stays mounted while closed so the chosen values survive.
export default function FilterToolbar({ search, inlineFilters, filterCount = 0, children }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return <div className={`filter-toolbar${open ? ' is-open' : ''}`}>
    <div className="filter-toolbar-row">
      {search}
      {inlineFilters}
      <button type="button" className="filter-toolbar-toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
        <SlidersHorizontal size={16} aria-hidden="true" />
        <span>Filters</span>
        {filterCount > 0 && <span className="portal-filter-count">{filterCount}<span className="sr-only"> active</span></span>}
        <ChevronDown size={16} className="filter-toolbar-chevron" aria-hidden="true" />
      </button>
    </div>
    <div id={panelId} className="filter-toolbar-panel" hidden={!open}>{children}</div>
  </div>;
}
