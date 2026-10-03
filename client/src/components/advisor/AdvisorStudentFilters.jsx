import React from 'react';

export default function AdvisorStudentFilters({ filters, setFilters }) {
  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>MAJOR</label>
        <select value={filters.major} onChange={(e) => updateFilter('major', e.target.value)} style={{ padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
          <option value="">All Majors</option>
          <option value="CS">Computer Science</option>
          <option value="DMET">Digital Media Engineering</option>
        </select>
      </div>

      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>STANDING</label>
        <select value={filters.academicStanding} onChange={(e) => updateFilter('academicStanding', e.target.value)} style={{ padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
          <option value="">All Standings</option>
          <option value="Good Academic Standing">Good Standing</option>
          <option value="Probation">Probation</option>
        </select>
      </div>

      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>SEMESTER</label>
        <input
          type="number"
          min="1" max="10"
          value={filters.currentSemester}
          onChange={(e) => updateFilter('currentSemester', e.target.value)}
          style={{ padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', width: '60px' }}
        />
      </div>
    </div>
  );
}
