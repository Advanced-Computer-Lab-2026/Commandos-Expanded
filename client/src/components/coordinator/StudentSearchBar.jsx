import React from 'react';

export default function StudentSearchBar({ value, onChange }) {
  return (
    <div className="search-label">
      Search students
      <input
        type="search"
        placeholder="Search by ID, name, or email…"
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </div>
  );
}
