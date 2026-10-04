import { RotateCcw } from 'lucide-react';

const workflowStatuses = [
  'Schedule Assigned', 'Not Started', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired',
  'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice',
  'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened',
];
const blockingSteps = [
  'Swap Approval',
  'Schedule Creation',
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
  { key: 'studentType', label: 'STUDENT TYPE', allLabel: 'All student types', options: [{ value: 'Normal Student', label: 'Normal Student' }, { value: 'Advising Student', label: 'Advising Student' }] },
  { key: 'major', label: 'MAJOR', allLabel: 'All majors', options: [{ value: 'CS', label: 'Computer Science (CS)' }, { value: 'DMET', label: 'Digital Media Engineering (DMET)' }] },
  { key: 'semester', label: 'CURRENT SEMESTER', allLabel: 'All semesters', options: Array.from({ length: 10 }, (_, index) => String(index + 1)) },
  { key: 'standing', label: 'ACADEMIC STANDING', allLabel: 'All academic standings', options: [{ value: 'Good Academic Standing', label: 'Good Academic Standing' }, 'Probation'] },
  { key: 'status', label: 'WORKFLOW STATUS', allLabel: 'All workflow statuses', options: workflowStatuses },
  { key: 'blockingStep', label: 'BLOCKING STEP', allLabel: 'All blocking steps', options: blockingSteps },
  { key: 'accountStatus', label: 'ACCOUNT STATUS', allLabel: 'All account statuses', options: ['Active', 'Inactive'] },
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
          <option value="">All assigned advisors</option>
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
