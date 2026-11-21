import FilterField from '../layout/FilterField';
import PortalSelect from '../common/PortalSelect';
import { RotateCcw } from 'lucide-react';

export default function AuditHistoryFilters({ filters, actions, onChange, onApply, onClear }) {
  function submit(event) {
    event.preventDefault();
    if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) return;
    onApply();
  }

  return (
    <form className="toolbar-filter-form" onSubmit={submit} aria-label="Schedule audit filters">
      <label>
        Action type
        <PortalSelect label="Action type" value={filters.action} onChange={event => onChange('action', event.target.value)}>
          <option value="">All actions</option>
          {actions.map(action => <option key={action} value={action}>{action}</option>)}
        </PortalSelect>
      </label>
      <FilterField><label>
        Start date
        <input type="date" value={filters.startDate} onChange={event => onChange('startDate', event.target.value)} />
      </label></FilterField>
      <FilterField><label>
        End date
        <input type="date" value={filters.endDate} onChange={event => onChange('endDate', event.target.value)} />
      </label></FilterField>
      <div className="toolbar-filter-actions">

        <button type="button" className="secondary" onClick={onClear}><RotateCcw size={15} aria-hidden="true" />Clear filters</button>
      </div>
      {filters.startDate && filters.endDate && filters.startDate > filters.endDate && <p className="form-error" role="alert">Start date must be on or before end date.</p>}
    </form>
  );
}
