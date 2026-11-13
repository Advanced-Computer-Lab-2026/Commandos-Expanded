import PortalSelect from '../common/PortalSelect';

const ExtraHoursFilterPanel = ({ filters, options, onFilterChange }) => {
  const updateFilter = (key, value) => {
    onFilterChange({ ...filters, [key]: value });
  };

  return (
    <div className="eh-filter-panel">
      <div className="eh-filter-item">
        <label htmlFor="eh-advisor-filter">Requesting Advisor</label>
        <PortalSelect label="Requesting Advisor" id="eh-advisor-filter" value={filters.advisorId} onChange={event => updateFilter('advisorId', event.target.value)}>
          <option value="">All advisors</option>
          {(options?.advisors || []).map(advisor => <option key={advisor._id} value={advisor._id}>{advisor.fullName} ({advisor.email})</option>)}
        </PortalSelect>
      </div>
      <div className="eh-filter-item">
        <label htmlFor="eh-decision-filter">Decision</label>
        <PortalSelect label="Decision"
          id="eh-decision-filter"
          value={filters.decision}
          onChange={(e) => updateFilter('decision', e.target.value)}
        >
          <option value="">All</option>
          {(options?.decisions || ['Pending', 'Approved', 'Rejected']).map(value => <option key={value} value={value}>{value}</option>)}
        </PortalSelect>
      </div>
      <div className="eh-filter-item">
        <label htmlFor="eh-option-filter">Settlement option</label>
        <PortalSelect label="Settlement option" id="eh-option-filter" value={filters.settlementOption} onChange={event => updateFilter('settlementOption', event.target.value)}>
          <option value="">All settlement options</option>
          {(options?.settlementOptions || ['None', 'Wallet', 'Payment Gateway', 'Deferred Installment']).map(value => <option key={value} value={value}>{value}</option>)}
        </PortalSelect>
      </div>
      <div className="eh-filter-item">
        <label htmlFor="eh-settlement-filter">Settlement</label>
        <PortalSelect label="Settlement"
          id="eh-settlement-filter"
          value={filters.settlementStatus}
          onChange={(e) => updateFilter('settlementStatus', e.target.value)}
        >
          <option value="">All</option>
          {(options?.settlementStatuses || ['Awaiting Coordinator Approval', 'Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded']).map(value => <option key={value} value={value}>{value}</option>)}
        </PortalSelect>
      </div>
      <button
        type="button"
        className="eh-button eh-button-quiet"
        onClick={() => onFilterChange({ studentId: '', advisorId: '', decision: '', settlementOption: '', settlementStatus: '' })}
      >
        Reset filters
      </button>
    </div>
  );
};

export default ExtraHoursFilterPanel;
