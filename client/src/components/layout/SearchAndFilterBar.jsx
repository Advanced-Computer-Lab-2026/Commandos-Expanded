import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import Modal from '../admin/Modal';
import MultiFilterSelect from '../common/MultiFilterSelect';

/** Feature pages retain ownership of staged values, search and API calls. */
export default function SearchAndFilterBar({ search, quickContent, filters = [], onFilterChange, onClearFilters, onMoreFiltersOpen, filterCount = 0, children }) {
  const [open, setOpen] = useState(false);
  return <section className="search-and-filter-bar" aria-label="Search and filters">
    <div className="search-and-filter-search">{search}</div>
    <div className="search-and-filter-quick">
      {quickContent}{filters.slice(0, 3).map(({ key, ...filter }) => <MultiFilterSelect key={key} {...filter} onChange={value => onFilterChange(key, value)} />)}
      {onClearFilters && filters.some(filter => Array.isArray(filter.value) && filter.value.length > 0) && <button type="button" className="secondary" aria-label="Clear quick filters" onClick={onClearFilters}>Clear</button>}
      {(children || filters.length > 3) && <button type="button" className="secondary more-filters-button" aria-haspopup="dialog" onClick={() => { onMoreFiltersOpen?.(); setOpen(true); }}>
        <SlidersHorizontal size={16} aria-hidden="true" />More filters{filterCount > 0 && <span className="portal-filter-count">{filterCount}<span className="sr-only"> active filters</span></span>}
      </button>}
    </div>
    {open && <Modal title="Filters" subtitle="Combine options within each filter." onClose={() => setOpen(false)}>
      <div className="search-filter-modal-body">
        {filters.slice(3).map(({ key, ...filter }) => <MultiFilterSelect key={key} {...filter} onChange={value => onFilterChange(key, value)} />)}
        {children}
      </div>
      <div className="modal-actions"><button type="button" className="secondary" onClick={() => setOpen(false)}>Done</button></div>
    </Modal>}
  </section>;
}
