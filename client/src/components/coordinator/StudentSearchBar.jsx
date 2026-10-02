import React from 'react';

export default function StudentSearchBar({ value, onChange }) {
  return (
    <label className="search-label">
      Search students
      <input
        type="search"
        placeholder="Search by name or ID..."
        value={value}
        onChange={onChange}
      />
    </label>
  );
}
