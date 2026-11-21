import { useId } from 'react';
import { RotateCcw, Search } from 'lucide-react';

// The search half of a FilterToolbar: the search box with explicit Search and Clear search buttons.
// `value` is the text being typed; nothing is searched until Search is pressed (or Enter), via `onSearch(trimmedText)`.
// `active` says a search is currently applied, so Clear search stays available after the box has been emptied.
export default function ToolbarSearch({ value, onChange, onSearch, onClear, placeholder, label = 'Search', loading = false, active = false, maxLength = 200, hideActions = false }) {
  const id = useId();
  const submit = event => { event.preventDefault(); onSearch(value.trim()); };
  const clear = () => { onChange(''); if (onClear) onClear(); else onSearch(''); };
  return <form className="toolbar-search-group" role="search" aria-label={label} onSubmit={submit}>
    <label className="filter-toolbar-search" htmlFor={id}>
      <Search size={18} aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input id={id} type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} maxLength={maxLength} />
    </label>
    {!hideActions && <div className="toolbar-search-actions">
      <button className="primary" type="submit" disabled={loading}><Search size={16} aria-hidden="true" /> Search</button>
      <button className="secondary" type="button" onClick={clear} disabled={!value && !active}><RotateCcw size={15} aria-hidden="true" /> Clear search</button>
    </div>}
  </form>;
}
