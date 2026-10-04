import { RotateCcw } from 'lucide-react';

const workflowStatuses = [
  'Schedule Assigned', 'Not Started', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired',
  'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice',
  'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened',
];
const blockingSteps = [
  'Awaiting group assignment',
  'Awaiting advisor',
  'Advisor building',
  'Student review',
  'Processing',
  'Swap completion',
  'Advisor editing',
  'None',
];
const filterOptions = [
  { key: 'studentType', label: 'STUDENT TYPE', allLabel: 'All', options: [{ value: 'Normal Student', label: 'Normal' }, { value: 'Advising Student', label: 'Advising' }] },
  { key: 'major', label: 'MAJOR', allLabel: 'All', options: ['CS', 'DMET'] },
  { key: 'semester', label: 'CURRENT SEMESTER', allLabel: 'All', options: Array.from({ length: 10 }, (_, index) => String(index + 1)) },
  { key: 'standing', label: 'ACADEMIC STANDING', allLabel: 'All', options: [{ value: 'Good Academic Standing', label: 'Good' }, 'Probation'] },
  { key: 'status', label: 'WORKFLOW STATUS', allLabel: 'All', options: workflowStatuses },
  { key: 'blockingStep', label: 'BLOCKING STEP', allLabel: 'All', options: blockingSteps },
  { key: 'accountStatus', label: 'ACCOUNT STATUS', allLabel: 'All', options: ['Active', 'Inactive'] },
];

export default function StudentFilterPanel({ filters = {}, setFilters, advisors = [], onClear }) {
  return (
    <div
      className="toolbar student-directory-filters"
    >
      {filterOptions.map(({ key, label, allLabel, options }) => (
        <label key={key}>
          <span className="eyebrow">{label}</span>
          <select value={filters[key] || ''} onChange={event => setFilters(key, event.target.value)}>
            <option value="">{allLabel}</option>
            {options.map(option => {
              const value = typeof option === 'string' ? option : option.value;
              const text = typeof option === 'string' ? option : option.label;
              return <option key={value} value={value}>{text}</option>;
            })}
          </select>
        </label>
      ))}
      <label>
        <span className="eyebrow">ASSIGNED ADVISOR</span>
        <select value={filters.advisor || ''} onChange={event => setFilters('advisor', event.target.value)}>
          <option value="">All advisors</option>
          <option value="unassigned">Unassigned</option>
          {advisors.map(advisor => <option key={advisor.id || advisor._id} value={advisor.id || advisor._id}>{advisor.fullName || advisor.name}</option>)}
        </select>
      </label>
      <button type="button" className="secondary student-filter-clear" onClick={onClear}>
        <RotateCcw size={15} aria-hidden="true" /> Clear filters
      </button>
    </div>
  );
}
