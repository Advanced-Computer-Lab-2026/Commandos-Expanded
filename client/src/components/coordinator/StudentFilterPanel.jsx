import { RotateCcw } from 'lucide-react';
import { useId } from 'react';
import SelectField from '../common/SelectField';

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
  const id = useId();
  return (
    <div
      className="toolbar student-directory-filters"
    >
      {filterOptions.map(({ key, label, allLabel, options }) => (
        <div className="student-filter-field" key={key}>
          <span className="eyebrow" id={`${id}-${key}`}>{label}</span>
          <SelectField labelledBy={`${id}-${key}`} value={filters[key] || ''} onChange={value => setFilters(key,value)}
            options={[{value:'',label:allLabel}, ...(key === 'status' ? filters.studentType === 'Normal Student' ? normalStatuses : filters.studentType === 'Advising Student' ? advisingStatuses : workflowStatuses : options).map(option => typeof option === 'string' ? {value:option,label:option} : option)]} />
        </div>
      ))}
      <div className="student-filter-field">
        <span className="eyebrow" id={`${id}-advisor`}>ASSIGNED ADVISOR</span>
        <SelectField labelledBy={`${id}-advisor`} value={filters.advisor || ''} onChange={value => setFilters('advisor',value)}
          options={[{value:'',label:'All assigned advisors'},{value:'unassigned',label:'Unassigned'}, ...advisors.map(advisor => ({value:advisor.id || advisor._id,label:advisor.fullName || advisor.name}))]} />
      </div>
      <button type="button" className="secondary student-filter-clear" onClick={onClear}>
        <RotateCcw size={15} aria-hidden="true" /> Clear filters
      </button>
    </div>
  );
}
