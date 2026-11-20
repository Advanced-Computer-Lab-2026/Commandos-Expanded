import { useState } from 'react';
import MultiFilterSelect from '../common/MultiFilterSelect';

const emptyFilters = { status: [], advisorId: [], courseId: [], submittedFrom: '', submittedTo: '' };
/* Req 45: filter by request status, advisor, course and submission date. The advisor filter is for Coordinators.
   Choices are staged here and only applied (and the list reloaded) when Apply filters is pressed. */
export default function SlotChangeFilterPanel({ filters, options, showAdvisorFilter, onChange, onClear }) {
  const [draft, setDraft] = useState(filters);
  const set = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const active = Object.values(filters).some(value => value.length > 0) || Object.values(draft).some(value => value.length > 0);
  const invalidDates = Boolean(draft.submittedFrom && draft.submittedTo && draft.submittedFrom > draft.submittedTo);
  const apply = event => { event.preventDefault(); if (!invalidDates) onChange(draft); };
  const clear = () => { setDraft(emptyFilters); onClear(); };

  return <div className="toolbar-filter-panel"><form className="toolbar-filter-form" aria-label="Request filters" onSubmit={apply}>
      <MultiFilterSelect label="Status" value={draft.status} onChange={value => set('status', value)} options={options.statuses.map(value => ({ value, label: value }))} />
      {showAdvisorFilter && <MultiFilterSelect label="Advisor" value={draft.advisorId} onChange={value => set('advisorId', value)} options={[{ value: 'unassigned', label: 'No advisor assigned' }, ...options.advisors.map(advisor => ({ value: advisor.id, label: advisor.fullName }))]} />}
      <MultiFilterSelect label="Course" value={draft.courseId} onChange={value => set('courseId', value)} options={options.courses.map(course => ({ value: course.id, label: `${course.code}\u2013${course.name}` }))} />
      <label>Submitted from
        <input type="date" value={draft.submittedFrom} max={draft.submittedTo || undefined}
          onChange={event => set('submittedFrom', event.target.value)} />
      </label>
      <label>Submitted to
        <input type="date" value={draft.submittedTo} min={draft.submittedFrom || undefined}
          onChange={event => set('submittedTo', event.target.value)} />
      </label>
      <div className="toolbar-filter-actions">
        <button type="submit" className="primary" disabled={invalidDates}>Apply filters</button>
        <button type="button" className="secondary" disabled={!active} onClick={clear}>Clear filters</button>
      </div>
    </form></div>;
}
