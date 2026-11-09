import React, { useEffect } from 'react';
import { Search, X } from 'lucide-react';

const ExtraHoursSearchBar = ({ value, onChange, onSearch }) => {
  useEffect(() => {
    const timeout = setTimeout(() => onSearch(value.trim()), 350);
    return () => clearTimeout(timeout);
  }, [value, onSearch]);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSearch(value.trim());
  };

  return (
    <form onSubmit={handleSubmit} className="eh-search-bar" role="search">
      <Search className="eh-search-icon" size={17} aria-hidden="true" />
      <input
        type="text"
        aria-label="Search by student ID"
        placeholder="Search by student ID, e.g. 64-12345"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && <button type="button" className="eh-search-clear" onClick={() => onChange('')} aria-label="Clear student ID search"><X size={16} /></button>}
      <span className="eh-search-hint">Auto-updates</span>
    </form>
  );
};

export default ExtraHoursSearchBar;
