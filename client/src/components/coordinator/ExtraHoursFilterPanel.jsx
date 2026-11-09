import React from 'react';

const ExtraHoursFilterPanel = ({ filters, onFilterChange }) => {
  const updateFilter = (key, value) => {
    onFilterChange({ ...filters, [key]: value });
  };

  return (
    <div className="eh-filter-panel">
      <div className="eh-filter-item">
        <label htmlFor="eh-decision-filter">Decision</label>
        <select
          id="eh-decision-filter"
          value={filters.decision}
          onChange={(e) => updateFilter('decision', e.target.value)}
        >
          <option value="">All</option>
          <option value="Pending">Pending</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
        </select>
      </div>
      <div className="eh-filter-item">
        <label htmlFor="eh-settlement-filter">Settlement</label>
        <select
          id="eh-settlement-filter"
          value={filters.settlementStatus}
          onChange={(e) => updateFilter('settlementStatus', e.target.value)}
        >
          <option value="">All</option>
          <option value="Awaiting Payment Choice">Awaiting Payment</option>
          <option value="Paid">Paid</option>
          <option value="Deferred to Next Installment">Deferred</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>
      <button
        type="button"
        className="eh-button eh-button-quiet"
        onClick={() => onFilterChange({ studentId: '', advisorId: '', decision: '', settlementStatus: '' })}
      >
        Reset filters
      </button>
    </div>
  );
};

export default ExtraHoursFilterPanel;
