import FilterField from '../layout/FilterField';
import { useState } from 'react';
import PortalSelect from '../common/PortalSelect';

const emptyFilters = { status: '', advisorId: '', courseId: '', submittedFrom: '', submittedTo: '' };
/* Req 45: filter by request status, advisor, course and submission date. The advisor filter is for Coordinators.
   The shared toolbar applies each valid change automatically. */
export default function SlotChangeFilterPanel({ filters, options, showAdvisorFilter, onChange, onClear }) {
  const [draft, setDraft] = useState(filters);
  const set = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const active = Object.values(filters).some(Boolean) || Object.values(draft).some(Boolean);
  const invalidDates = Boolean(draft.submittedFrom && draft.submittedTo && draft.submittedFrom > draft.submittedTo);
  const apply = event => { event.preventDefault(); if (!invalidDates) onChange(draft); };
  const clear = () => { setDraft(emptyFilters); onClear(); };

  return <div className="toolbar-filter-panel"><form className="toolbar-filter-form" aria-label="Request filters" onSubmit={apply}>
      <label>Status
        <PortalSelect label="Status" value={draft.status} onChange={event => set('status', event.target.value)}>
          <option value="">All statuses</option>
          {options.statuses.map(status => <option key={status} value={status}>{status}</option>)}
        </PortalSelect>
      </label>
      {showAdvisorFilter && <label>Advisor
        <PortalSelect label="Advisor" value={draft.advisorId} onChange={event => set('advisorId', event.target.value)}>
          <option value="">All advisors</option>
          <option value="unassigned">No advisor assigned</option>
          {options.advisors.map(advisor => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
        </PortalSelect>
      </label>}
      <label>Course
        <PortalSelect label="Course" value={draft.courseId} onChange={event => set('courseId', event.target.value)}>
          <option value="">All courses</option>
          {options.courses.map(course => <option key={course.id} value={course.id}>{course.code} – {course.name}</option>)}
        </PortalSelect>
      </label>
      <FilterField><label>Submitted from
        <input type="date" value={draft.submittedFrom} max={draft.submittedTo || undefined}
          onChange={event => set('submittedFrom', event.target.value)} />
      </label></FilterField>
      <FilterField><label>Submitted to
        <input type="date" value={draft.submittedTo} min={draft.submittedFrom || undefined}
          onChange={event => set('submittedTo', event.target.value)} />
      </label></FilterField>
      <div className="toolbar-filter-actions">

        <button type="button" className="secondary" disabled={!active} onClick={clear}>Clear filters</button>
      </div>
      {invalidDates && <p className="form-error" role="alert">Start date must be on or before end date.</p>}
    </form></div>;
}
