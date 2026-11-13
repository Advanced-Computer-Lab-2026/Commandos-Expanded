import PortalSelect from '../common/PortalSelect';
import { RotateCcw, Search } from 'lucide-react';

export default function AuditHistoryFilters({ filters, actions, onChange, onApply, onClear }) {
  function submit(event) {
    event.preventDefault();
    onApply();
  }

  return (
    <form className="audit-filter-panel" onSubmit={submit} aria-label="Schedule audit filters">
      <label>
        <span className="eyebrow">ACTION TYPE</span>
        <PortalSelect label="ACTION TYPE" value={filters.action} onChange={event => onChange('action', event.target.value)}>
          <option value="">All actions</option>
          {actions.map(action => <option key={action} value={action}>{action}</option>)}
        </PortalSelect>
      </label>
      <label>
        <span className="eyebrow">START DATE</span>
        <input type="date" value={filters.startDate} onChange={event => onChange('startDate', event.target.value)} />
      </label>
      <label>
        <span className="eyebrow">END DATE</span>
        <input type="date" value={filters.endDate} onChange={event => onChange('endDate', event.target.value)} />
      </label>
      <div className="audit-filter-actions">
        <button type="submit" className="primary"><Search size={16} aria-hidden="true" />Apply filters</button>
        <button type="button" className="secondary" onClick={onClear}><RotateCcw size={15} aria-hidden="true" />Clear filters</button>
      </div>
    </form>
  );
}
