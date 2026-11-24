import FilterFields from '../layout/FilterFields';
import MultiFilterSelect from '../common/MultiFilterSelect';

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

export default function StudentFilterPanel({ filters = {}, setFilters, advisors = [], mode = 'all' }) {
  const quickKeys = ['studentType', 'major', 'semester'];
  const visibleFilters = filterOptions.filter(option => mode === 'quick' ? quickKeys.includes(option.key) : mode === 'remaining' ? !quickKeys.includes(option.key) : true);
  return (
    <div
      className="student-roster-filter-fields"
    ><FilterFields>
      {visibleFilters.map(({ key, label, options }) => (
        <div className="filter-group" key={key}>
          <MultiFilterSelect label={label} value={filters[key] || []} onChange={value => setFilters(key,value)}
            options={options.map(option => typeof option === 'string' ? {value:option,label:option} : option)} />
        </div>
      ))}
      {mode !== 'quick' && <div className="filter-group">
        <MultiFilterSelect label="ASSIGNED ADVISOR" value={filters.advisor || []} onChange={value => setFilters('advisor',value)}
          options={[{value:'unassigned',label:'Unassigned'}, ...advisors.map(advisor => ({value:advisor.id || advisor._id,label:advisor.fullName || advisor.name}))]} />
      </div>}
    </FilterFields></div>
  );
}
