import { useContext, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import FilterField from '../layout/FilterField';
import { FilterContext } from '../layout/filterContext';

export default function MultiFilterSelect({ label, value = [], options, onChange, onOpen, disabled = false }) {
  const ref = useRef(null);
  const context = useContext(FilterContext);
  const [search, setSearch] = useState('');
  const change = next => { onChange(next); context?.changed(); };
  const labelId = useId();
  useEffect(() => {
    const closeOutside = event => { if (ref.current && !ref.current.contains(event.target)) ref.current.open = false; };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  const selected = options.filter(option => value.includes(option.value));
  const matching = options.filter(option => `${option.label} ${option.value}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <FilterField><div className="eh-filter-item">
    <span id={labelId} className="eh-multi-filter-label">{label}</span>
    <details className="multi-filter-select" ref={ref} onToggle={event => { if (event.currentTarget.open) onOpen?.(); }} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); ref.current.open = false; ref.current.querySelector('summary').focus(); }
    }}>
      <summary aria-labelledby={`${labelId} ${labelId}-value`} aria-disabled={disabled} onClick={event => { if (disabled) event.preventDefault(); }}>
        <span id={`${labelId}-value`} title={selected.map(option => option.label).join(', ') || 'All'}>{selected.length === 0 ? 'All' : selected.length === 1 ? selected[0].label : `${selected.length} selected`}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      <div className="multi-filter-options" role="group" aria-labelledby={labelId}>
        <input type="search" aria-label={`Search ${label} options`} placeholder="Search options…" value={search} onChange={event => { event.stopPropagation(); setSearch(event.target.value); }} />
        <div className="multi-filter-option-list">
        {matching.map(option => <label key={option.value}>
          <input type="checkbox" aria-label={option.label} disabled={disabled || option.disabled} checked={value.includes(option.value)} onChange={event => change(event.target.checked ? [...value, option.value] : value.filter(item => item !== option.value))} />
          <span>{option.label}</span>
        </label>)}
        </div>
        {!!options.length && !matching.length && <p>No matching options.</p>}
        {!options.length && <p>No options available.</p>}
      </div>
    </details>
  </div></FilterField>;
}
