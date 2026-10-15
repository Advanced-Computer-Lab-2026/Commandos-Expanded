import { RotateCcw } from 'lucide-react';

const normalStatuses = ['Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired'];
const advisingStatuses = ['Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened'];
const workflowStatuses = [...normalStatuses, ...advisingStatuses];
const blockingSteps = [
  'None',
  'Awaiting Swap Completion',
  'Awaiting Draft Creation',
  'Awaiting Draft Completion',
  'Schedule Validation Issue',
  'Awaiting Student Review',
  'Awaiting Slot-Change Decision',
  'Awaiting Coordinator Approval',
  'Awaiting Payment Choice',
  'Awaiting Payment Completion',
  'Awaiting Schedule Processing',
];
const filterOptions = [
  { key: 'studentType', label: 'STUDENT TYPE', allLabel: 'All student types', options: [{ value: 'Normal Student', label: 'Normal Student' }, { value: 'Advising Student', label: 'Advising Student' }] },
  { key: 'major', label: 'MAJOR', allLabel: 'All majors', options: [{ value: 'CS', label: 'Computer Science (CS)' }, { value: 'DMET', label: 'Digital Media Engineering (DMET)' }] },
  { key: 'semester', label: 'CURRENT SEMESTER', allLabel: 'All semesters', options: Array.from({ length: 10 }, (_, index) => String(index + 1)) },
  { key: 'standing', label: 'ACADEMIC STANDING', allLabel: 'All academic standings', options: [{ value: 'Good Academic Standing', label: 'Good Academic Standing' }, 'Probation'] },
  { key: 'status', label: 'WORKFLOW STATUS', allLabel: 'All workflow statuses', options: workflowStatuses },
  { key: 'blockingStep', label: 'BLOCKING STATUS', allLabel: 'All blocking statuses', options: blockingSteps },
  { key: 'accountStatus', label: 'ACCOUNT STATUS', allLabel: 'All account statuses', options: ['Active', 'Inactive'] },
];

export default function StudentFilterPanel({ filters = {}, setFilters, advisors = [], onClear }) {
  return (
    <div className="directory-filter-panel">
      <div className="results-heading directory-filter-heading">
        <div><h2>Filter students</h2><p>Combine filters to narrow your results.</p></div>
        <button type="button" className="secondary student-filter-clear" onClick={onClear}>
          <RotateCcw size={15} aria-hidden="true" /> Clear filters
        </button>
      </div>
    <div
      className="toolbar student-directory-filters"
    >
      {filterOptions.map(({ key, label, allLabel, options }) => (
        <label key={key}>
          <span className="filter-label">{label}</span>
          <select value={filters[key] || ''} onChange={event => setFilters(key, event.target.value)}>
            <option value="">{allLabel}</option>
            {(key === 'status' ? filters.studentType === 'Normal Student' ? normalStatuses : filters.studentType === 'Advising Student' ? advisingStatuses : workflowStatuses : options).map(option => {
              const value = typeof option === 'string' ? option : option.value;
              const text = typeof option === 'string' ? option : option.label;
              return <option key={value} value={value}>{text}</option>;
            })}
          </select>
        </label>
      ))}
      <label>
        <span className="filter-label">ASSIGNED ADVISOR</span>
        <select value={filters.advisor || ''} onChange={event => setFilters('advisor', event.target.value)}>
          <option value="">All assigned advisors</option>
          <option value="unassigned">Unassigned</option>
          {advisors.map(advisor => <option key={advisor.id || advisor._id} value={advisor.id || advisor._id}>{advisor.fullName || advisor.name}</option>)}
        </select>
      </label>
    </div>
    </div>
  );
}
