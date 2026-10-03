import { ListFilter, RotateCcw } from 'lucide-react';

const workflowStatuses = [
  'Schedule Assigned',
  'Not Started',
  'Swap Request Open',
  'Swap Completed',
  'Swap Withdrawn',
  'Swap Expired',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process',
  'Processed',
  'Reopened',
];

const blockingSteps = [
  'Awaiting group assignment',
  'Awaiting advisor',
  'Advisor building',
  'Student review',
  'Processing',
  'Swap completion',
  'Advisor editing',
  '—',
];

const filterOptions = [
  {
    key: 'studentType',
    label: 'STUDENT TYPE',
    allLabel: 'All student types',
    options: ['Normal Student', 'Advising Student'],
  },
  { key: 'major', label: 'MAJOR', allLabel: 'All majors', options: ['CS', 'DMET'] },
  {
    key: 'semester',
    label: 'SEMESTER',
    allLabel: 'Any semester',
    options: Array.from({ length: 10 }, (_, index) => String(index + 1)),
  },
  {
    key: 'standing',
    label: 'STANDING',
    allLabel: 'Any standing',
    options: ['Good Academic Standing', 'Probation'],
  },
  { key: 'status', label: 'WORKFLOW STATUS', allLabel: 'Any status', options: workflowStatuses },
  { key: 'blockingStep', label: 'BLOCKING STEP', allLabel: 'Any step', options: blockingSteps },
  { key: 'accountStatus', label: 'ACCOUNT STATUS', allLabel: 'Any account', options: ['Active', 'Inactive'] },
];

export default function StudentFilterPanel({
  filters = {},
  setFilters,
  advisors = [],
  onClear,
}) {
  return (
    <div
      className="toolbar"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
        gap: '14px',
        alignItems: 'end',
        width: '100%',
        maxWidth: '1280px',
      }}
    >
      <div
        style={{
          gridColumn: '1 / -1',
          display: 'flex',
          alignItems: 'center',
          gap: '9px',
          color: '#182844',
        }}
      >
        <ListFilter size={17} color="#2663dc" aria-hidden="true" />
        <h3 style={{ margin: 0 }}>Filters</h3>
      </div>

      {filterOptions.map(({ key, label, allLabel, options }) => (
        <label key={key}>
          <span className="eyebrow">{label}</span>
          <select
            value={filters[key] || ''}
            onChange={event => setFilters(key, event.target.value)}
          >
            <option value="">{allLabel}</option>
            {options.map(option => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      ))}

      <label>
        <span className="eyebrow">Advisor</span>
        <select
          value={filters.advisor || ''}
          onChange={event => setFilters('advisor', event.target.value)}
        >
          <option value="">All advisors</option>
          <option value="unassigned">Unassigned</option>
          {advisors.map(advisor => (
            <option key={advisor._id} value={advisor._id}>
              {advisor.fullName || advisor.name} ({advisor._id})
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        className="secondary"
        onClick={onClear}
        style={{ gridColumn: '1 / -1', justifySelf: 'end' }}
      >
        <RotateCcw size={15} aria-hidden="true" />
        Clear filters
      </button>
    </div>
  );
}
