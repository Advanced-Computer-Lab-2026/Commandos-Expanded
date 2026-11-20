import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search } from 'lucide-react';

export default function MultiFilterSelect({ label, value = [], options = [], onChange, onOpen }) {
  const ref = useRef(null);
  const popup = useRef(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({});
  const [portalTarget, setPortalTarget] = useState(null);
  const labelId = useId();
  useEffect(() => {
    const closeOutside = event => { if (!ref.current?.contains(event.target) && !popup.current?.contains(event.target)) { if (ref.current) ref.current.open = false; setOpen(false); } };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = ref.current.querySelector('summary').getBoundingClientRect();
      const width = Math.min(320, window.innerWidth - 24);
      const below = window.innerHeight - rect.bottom - 12;
      setPosition({ width, left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)), maxHeight: Math.max(140, Math.min(360, below >= 220 ? below : rect.top - 12)), ...(below >= 220 ? { top: rect.bottom + 4 } : { bottom: window.innerHeight - rect.top + 4 }) });
    };
    place(); popup.current?.querySelector('input[type=search]')?.focus();
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);
  value = Array.isArray(value) ? value : value ? [value] : [];
  const selected = options.filter(option => value.includes(option.value));
  return <div className="eh-filter-item">
    <span id={labelId} className="eh-multi-filter-label">{label}</span>
    <details className="multi-filter-select" ref={ref} onToggle={event => { setPortalTarget(event.currentTarget.closest('dialog') || document.body); setOpen(event.currentTarget.open); if (event.currentTarget.open) { setQuery(''); onOpen?.(); } }} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); ref.current.open = false; ref.current.querySelector('summary').focus(); }
    }}>
      <summary aria-labelledby={`${labelId} ${labelId}-value`}>
        <span id={`${labelId}-value`}>{selected.length === 0 ? 'All' : selected.length === 1 ? selected[0].label : `${selected.length} selected`}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      {open && createPortal(<div ref={popup} className="multi-filter-options searchable-filter-popup" style={position} role="group" aria-labelledby={labelId} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); ref.current.open = false; setOpen(false); ref.current.querySelector('summary').focus(); } }}>
        <label className="filter-option-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Search {label} options</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${label.toLowerCase()}…`} /></label>
        <button type="button" className="text-button" onClick={() => onChange([])}>Clear selection</button>
        {options.filter(option => String(option.label).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(option => <label key={option.value}>
          <input type="checkbox" checked={value.includes(option.value)} onChange={event => onChange(event.target.checked ? [...value, option.value] : value.filter(item => item !== option.value))} />
          <span>{option.label}</span>
        </label>)}
        {!options.length && <p>No options available.</p>}
        {options.length > 0 && !options.some(option => String(option.label).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) && <p role="status">No matching options.</p>}
        <button type="button" className="secondary" onClick={() => { ref.current.open = false; setOpen(false); ref.current.querySelector('summary').focus(); }}>Done</button>
      </div>, portalTarget || document.body)}
    </details>
  </div>;
}
