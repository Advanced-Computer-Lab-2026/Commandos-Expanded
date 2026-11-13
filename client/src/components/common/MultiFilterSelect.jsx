import { useEffect, useId, useRef } from 'react';
import { ChevronDown } from 'lucide-react';

export default function MultiFilterSelect({ label, value = [], options, onChange, onOpen }) {
  const ref = useRef(null);
  const labelId = useId();
  useEffect(() => {
    const closeOutside = event => { if (ref.current && !ref.current.contains(event.target)) ref.current.open = false; };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  const selected = options.filter(option => value.includes(option.value));
  return <div className="eh-filter-item">
    <span id={labelId} className="eh-multi-filter-label">{label}</span>
    <details className="multi-filter-select" ref={ref} onToggle={event => { if (event.currentTarget.open) onOpen?.(); }} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); ref.current.open = false; ref.current.querySelector('summary').focus(); }
    }}>
      <summary aria-labelledby={`${labelId} ${labelId}-value`}>
        <span id={`${labelId}-value`}>{selected.length === 0 ? 'All' : selected.length === 1 ? selected[0].label : `${selected.length} selected`}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      <div className="multi-filter-options" role="group" aria-labelledby={labelId}>
        <button type="button" className="text-button" onClick={() => onChange([])}>Clear selection</button>
        {options.map(option => <label key={option.value}>
          <input type="checkbox" checked={value.includes(option.value)} onChange={event => onChange(event.target.checked ? [...value, option.value] : value.filter(item => item !== option.value))} />
          <span>{option.label}</span>
        </label>)}
        {!options.length && <p>No options available.</p>}
      </div>
    </details>
  </div>;
}
