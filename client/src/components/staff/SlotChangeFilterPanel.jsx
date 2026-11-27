/* The selected submission date applies immediately to the Cairo date shown in the table. */
export default function SlotChangeFilterPanel({ filters, onChange }) {
  return <div className="toolbar-filter-panel"><div className="toolbar-filter-form" aria-label="Submission date filter">
    <label>Submission date
      <input type="date" value={filters.submittedFrom}
        onChange={event => onChange({ ...filters, submittedFrom: event.target.value, submittedTo: event.target.value })} />
    </label>
  </div></div>;
}
