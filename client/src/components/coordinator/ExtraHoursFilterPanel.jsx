import FilterFields from '../layout/FilterFields';
import MultiFilterSelect from '../common/MultiFilterSelect';

const ExtraHoursFilterPanel = ({ filters, options, onFilterChange }) => {
  const updateFilter = (key, value) => onFilterChange({ ...filters, [key]: value });
  const choices = values => values.map(value => ({ value, label: value }));
  return <div className="eh-filter-panel"><FilterFields>
    <MultiFilterSelect label="Requesting advisor" value={filters.advisorId}
      options={(options?.advisors || []).map(advisor => ({ value: advisor._id, label: `${advisor.fullName} (${advisor.email})` }))}
      onChange={value => updateFilter('advisorId', value)} />
    <MultiFilterSelect label="Decision" value={filters.decision}
      options={choices(options?.decisions || ['Pending', 'Approved', 'Rejected'])}
      onChange={value => updateFilter('decision', value)} />
    <MultiFilterSelect label="Settlement option" value={filters.settlementOption}
      options={choices(options?.settlementOptions || ['None', 'Wallet', 'Payment Gateway', 'Deferred Installment'])}
      onChange={value => updateFilter('settlementOption', value)} />
    <MultiFilterSelect label="Settlement" value={filters.settlementStatus}
      options={choices(options?.settlementStatuses || ['Awaiting Coordinator Approval', 'Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded'])}
      onChange={value => updateFilter('settlementStatus', value)} />
  </FilterFields></div>;
};

export default ExtraHoursFilterPanel;
