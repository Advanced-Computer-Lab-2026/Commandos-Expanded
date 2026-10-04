import React from 'react';

export default function StudentFilters({ filters, setFilters, showAdvisorFilter = true }) {
  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {showAdvisorFilter && (
        <div className="filter-group">
          <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>ADVISOR</label>
          <select value={filters.advisorId} onChange={(e) => updateFilter('advisorId', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
            <option value="all">All Advisors</option>
            {/* Advisors list would be fetched here in a full implementation */}
            <option value="me">My Students</option>
          </select>
        </div>
      )}

      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>MAJOR</label>
        <select value={filters.major} onChange={(e) => updateFilter('major', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
          <option value="">All Majors</option>
          <option value="CS">Computer Science</option>
          <option value="DMET">Digital Media Engineering</option>
        </select>
      </div>

      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>STANDING</label>
        <select value={filters.academicStanding} onChange={(e) => updateFilter('academicStanding', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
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
          style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
        />
      </div>

      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>WORKFLOW STATUS</label>
        <select value={filters.workflowStatus || ''} onChange={(e) => updateFilter('workflowStatus', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
          <option value="">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="In Progress">In Progress</option>
          <option value="Completed">Completed</option>
        </select>
      </div>

      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>ADVISING REASON</label>
        <select value={filters.advisingReason || ''} onChange={(e) => updateFilter('advisingReason', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
          <option value="">All Reasons</option>
          <option value="Course Selection">Course Selection</option>
          <option value="Graduation Audit">Graduation Audit</option>
          <option value="Academic Warning">Academic Warning</option>
        </select>
      </div>
    </div>
  );
}