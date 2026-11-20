import MultiFilterSelect from '../common/MultiFilterSelect';
import { RotateCcw, Search } from 'lucide-react';

export default function AuditHistoryFilters({ filters, actions, onChange, onApply, onClear }) {
  function submit(event) {
    event.preventDefault();
    onApply();
  }

  return (
    <form className="toolbar-filter-form" onSubmit={submit} aria-label="Schedule audit filters">
      <MultiFilterSelect label="Action type" value={filters.action} options={actions.map(value => ({ value, label: value }))} onChange={value => onChange('action', value)} />
      <label>
        Start date
        <input type="date" value={filters.startDate} onChange={event => onChange('startDate', event.target.value)} />
      </label>
      <label>
        End date
        <input type="date" value={filters.endDate} onChange={event => onChange('endDate', event.target.value)} />
      </label>
      <div className="toolbar-filter-actions">
        <button type="submit" className="primary"><Search size={16} aria-hidden="true" />Apply filters</button>
        <button type="button" className="secondary" onClick={onClear}><RotateCcw size={15} aria-hidden="true" />Clear filters</button>
      </div>
    </form>
  );
}
