import React from 'react';

export default function StudentFilterPanel({ filters, setFilters, advisors = [], onClear }) {
  const filterOptions = [
    { key: 'studentType', label: 'Type', options: ['Normal Student', 'Advising Student'] },
    { key: 'major', label: 'Major', options: ['CS', 'DMET'] },
    { key: 'semester', label: 'Semester', options: Array.from({ length: 10 }, (_, i) => (i + 1).toString()) },
    { key: 'standing', label: 'Standing', options: ['Good Academic Standing', 'Probation'] },
    {
      key: 'status',
      label: 'Workflow',
      options: [
        'Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn',
        'Swap Expired', 'Not Started', 'Draft', 'Ready for Student Review',
        'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice',
        'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened'
      ]
    },
    {
      key: 'blockingStep',
      label: 'Blocking Step',
      options: [
        'Awaiting group assignment', 'Awaiting advisor', 'Advisor building',
        'Student review', 'Processing', 'Swap completion', 'Advisor editing'
      ]
    },
    { key: 'accountStatus', label: 'Account', options: ['Active', 'Inactive'] },
  ];

  return (
    <div className="filter-grid" style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
      gap: '12px',
      alignItems: 'end',
      width: '100%'
    }}>
      {filterOptions.map(({ key, label, options }) => (
        <label key={key}>
          {label}
          <select
            value={filters[key] || ''}
            onChange={e => setFilters(key, e.target.value)}
          >
            <option value="">All {label.toLowerCase()}s</option>
            {options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
          </select>
        </label>
      ))}

      <label>
        Advisor
        <select
          value={filters.advisor || ''}
          onChange={e => setFilters('advisor', e.target.value)}
        >
          <option value="">All Advisors</option>
          <option value="unassigned">Unassigned</option>
          {advisors.map(advisor => (
            <option key={advisor._id} value={advisor._id}>{advisor.fullName}</option>
          ))}
        </select>
      </label>

      <button className="secondary" onClick={onClear}>
        Clear filters
      </button>
    </div>
  );
}
