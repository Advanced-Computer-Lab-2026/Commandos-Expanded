import { useId } from 'react';
import { Search } from 'lucide-react';

// A nonempty query is applied with Search or Enter; clearing the field restores unsearched results immediately.
export default function ToolbarSearch({ value, onChange, onSearch, onClear, placeholder, label = 'Search', loading = false, maxLength = 200 }) {
  const id = useId();
  const submit = event => { event.preventDefault(); onSearch(value.trim()); };
  const change = event => {
    const nextValue = event.target.value;
    onChange(nextValue);
    if (!nextValue.trim()) {
      if (onClear) onClear();
      else onSearch('');
    }
  };
  return <form className="toolbar-search-group" role="search" aria-label={label} onSubmit={submit}>
    <label className="filter-toolbar-search" htmlFor={id}>
      <Search size={18} aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input id={id} type="search" value={value} onChange={change} placeholder={placeholder} maxLength={maxLength} />
    </label>
    <div className="toolbar-search-actions">
      <button className="toolbar-search-submit" type="submit" disabled={loading}><Search size={16} aria-hidden="true" /> Search</button>
    </div>
  </form>;
}
