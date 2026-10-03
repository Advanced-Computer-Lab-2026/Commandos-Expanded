import React from 'react';

export default function AdvisorStudentSearchBar({ value, onChange }) {
  return (
    <div style={{ marginBottom: '16px' }}>
      <input
        type="text"
        placeholder="Search by name, email, or student ID..."
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: '100%',
          padding: '10px 12px',
          borderRadius: '8px',
          border: '1px solid #cbd5e1',
          fontSize: '14px',
        }}
      />
    </div>
  );
}
