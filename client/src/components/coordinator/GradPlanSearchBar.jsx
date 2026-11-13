import { RotateCcw, Search } from 'lucide-react';

export default function GradPlanSearchBar({
  searchText,
  onChange,
  onSearch,
  onClear,
  loading,
}) {
  function submit(event) {
    event.preventDefault();
    onSearch(searchText.trim());
  }

  function clear() {
    onChange('');
    onClear();
  }

  return (
    <section className="data-card grad-plan-search-card" aria-label="Search submitted graduation plans">
      <form className="grad-plan-search-form" onSubmit={submit}>
        <label htmlFor="grad-plan-search">Search graduation plans</label>
        <div className="grad-plan-search-controls">
          <div className="grad-plan-search-input">
            <Search size={17} aria-hidden="true" />
            <input
              id="grad-plan-search"
              type="search"
              value={searchText}
              onChange={(event) => onChange(event.target.value)}
              placeholder="Search by student ID, advisor name or GUC email..."
              maxLength={120}
            />
          </div>
          <button className="primary" type="submit" disabled={loading}>
            <Search size={16} /> Search
          </button>
          <button className="secondary" type="button" onClick={clear} disabled={loading && !searchText}>
            <RotateCcw size={15} /> Clear search
          </button>
        </div>
      </form>
    </section>
  );
}
