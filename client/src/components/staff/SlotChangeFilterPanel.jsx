/* Submission dates apply immediately; other filters remain beside the search box. */
export default function SlotChangeFilterPanel({ filters, onChange }) {
  const set = (key, value) => onChange({ ...filters, [key]: value });
  return <div className="toolbar-filter-panel"><div className="toolbar-filter-form" aria-label="Submission date filters">
    <label>Submitted from
      <input type="date" value={filters.submittedFrom} max={filters.submittedTo || undefined}
        onChange={event => set('submittedFrom', event.target.value)} />
    </label>
    <label>Submitted to
      <input type="date" value={filters.submittedTo} min={filters.submittedFrom || undefined}
        onChange={event => set('submittedTo', event.target.value)} />
    </label>
  </div></div>;
}
