import { useEffect, useId, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { createAutomaticSearch } from '../../utils/automaticSearch';

// Search automatically after a typing pause; keep the parent's existing query,
// filter and pagination handlers. Empty input and Enter cancel queued searches.
export default function ToolbarSearch({ value, onChange, onSearch, placeholder, label = 'Search', loading = false, maxLength = 200 }) {
  const id = useId();
  const latestSearch = useRef(onSearch);
  const initialValue = useRef(value);
  const automatic = useRef(null);
  const [composing, setComposing] = useState(false);
  useEffect(() => { latestSearch.current = onSearch; });
  useEffect(() => {
    const search = createAutomaticSearch(text => latestSearch.current(text), initialValue.current);
    automatic.current = search;
    return () => search.cancel();
  }, []);
  useEffect(() => {
    if (composing) automatic.current?.cancel();
    else automatic.current?.schedule(value);
    return () => automatic.current?.cancel();
  }, [value, composing]);
  const submit = event => { event.preventDefault(); if (!composing) automatic.current?.flush(value); };
  return <form className="toolbar-search-group" role="search" aria-label={label} aria-busy={loading} onSubmit={submit}>
    <label className="filter-toolbar-search" htmlFor={id}>
      <Search size={18} aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input id={id} type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} maxLength={maxLength}
        onCompositionStart={() => { automatic.current?.cancel(); setComposing(true); }} onCompositionEnd={() => setComposing(false)} />
    </label>
  </form>;
}
