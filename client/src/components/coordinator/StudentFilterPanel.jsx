import React from 'react';

export default function StudentFilterPanel({ filters, setFilters, advisors = [], onClear }) {
  const filterConfigs = [
    { key: 'studentType', label: 'Type', options: ['Normal Student', 'Advising Student'] },
    { key: 'major', label: 'Major', options: ['CS', 'DMET'] },
    { key: 'semester', label: 'Semester', options: [1, 2, 3, 4, 5, 6, 7, 8].map(String) },
    { key: 'standing', label: 'Standing', options: ['Good Academic Standing', 'Probation'] },
    { key: 'accountStatus', label: 'Account', options: ['active', 'inactive'] },
    { key: 'status', label: 'Status', options: ['Not Started', 'Draft', 'Ready for Student Review', 'Processed', 'Reopened'] },
    { key: 'blockingStep', label: 'Blocking Step', options: ['Resolve lecture conflict', 'Choose payment method', 'Retry failed payment', 'Coordinator approval'] },
  ];

  const handleFilterChange = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  return (
    <>
      {filterConfigs.map(({ key, label, options }) => (
        <label key={key}>
          {label}
          <select value={filters[key] || ''} onChange={e => handleFilterChange(key, e.target.value)}>
            <option value="">Any {label.toLowerCase()}</option>
            {options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
          </select>
        </label>
      ))}

      <label>
        Advisor
        <select value={filters.advisor || ''} onChange={e => handleFilterChange('advisor', e.target.value)}>
          <option value="">Any Advisor</option>
          <option value="unassigned">Unassigned</option>
          {advisors.map(adv => (
            <option key={adv._id} value={adv._id}>{adv.fullName}</option>
          ))}
        </select>
      </label>

      <button className="secondary" onClick={onClear} disabled={Object.values(filters).every(v => !v)}>
        Clear filters
      </button>
    </>
  );
}
