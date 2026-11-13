import { Search, X } from 'lucide-react';

export default function AuditHistorySearchBar({ value, onChange, onSearch }) {
  function submit(event) {
    event.preventDefault();
    onSearch(value.trim());
  }

  function clear() {
    onChange('');
    onSearch('');
  }

  return (
    <form className="audit-search" onSubmit={submit} role="search" aria-label="Search audit history">
      <label htmlFor="audit-history-search">
        <span className="eyebrow">SEARCH AUDIT HISTORY</span>
        <span className="audit-search-input-wrap">
          <Search size={17} aria-hidden="true" />
          <input
            id="audit-history-search"
            type="search"
            maxLength={200}
            value={value}
            onChange={event => onChange(event.target.value)}
            placeholder="Search by student ID, staff name or GUC email"
          />
        </span>
      </label>
      <div className="audit-search-actions">
        <button type="submit" className="primary"><Search size={16} aria-hidden="true" />Search</button>
        <button type="button" className="secondary" onClick={clear} disabled={!value}>
          <X size={15} aria-hidden="true" />Clear search
        </button>
      </div>
    </form>
  );
}
