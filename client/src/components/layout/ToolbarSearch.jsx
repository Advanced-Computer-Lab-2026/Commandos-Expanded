import { useEffect, useId, useRef } from 'react';
import { Search } from 'lucide-react';

// Debounce typing, but apply clearing and Enter immediately. Keep callback changes
// from replaying a search when results or filters update.
export default function ToolbarSearch({ value, onChange, onSearch, onClear, placeholder, label = 'Search', maxLength = 200 }) {
  const id = useId();
  const callbacks = useRef({ onSearch, onClear });
  const applied = useRef(value.trim());
  useEffect(() => { callbacks.current = { onSearch, onClear }; });
  useEffect(() => {
    const next = value.trim();
    if (next === applied.current) return;
    const apply = () => {
      if (applied.current === next) return;
      applied.current = next;
      if (!next && callbacks.current.onClear) callbacks.current.onClear();
      else callbacks.current.onSearch(next);
    };
    if (!next) { apply(); return; }
    const timeout = setTimeout(apply, 300);
    return () => clearTimeout(timeout);
  }, [value]);
  const submit = event => {
    event.preventDefault();
    if (applied.current === value.trim()) return;
    applied.current = value.trim();
    onSearch(value.trim());
  };
  const change = event => {
    const nextValue = event.target.value;
    onChange(nextValue);
  };
  return <form className="toolbar-search-group" role="search" aria-label={label} onSubmit={submit}>
    <label className="filter-toolbar-search" htmlFor={id}>
      <Search size={18} aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input id={id} type="search" value={value} onChange={change} placeholder={placeholder} maxLength={maxLength} />
    </label>
  </form>;
}
