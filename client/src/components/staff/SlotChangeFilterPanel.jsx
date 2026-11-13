import PortalSelect from '../common/PortalSelect';
/* Req 45: filter by request status, advisor, course and submission date. The advisor filter is for Coordinators. */
export default function SlotChangeFilterPanel({ filters, options, showAdvisorFilter, onChange, onClear, optionsDisabled = false, optionsDescribedBy }) {
  const set = (key, value) => onChange({ ...filters, [key]: value });
  const active = Object.values(filters).some(Boolean);

  return <section className="data-card sc-filters" aria-label="Request filters">
    <div className="sc-filters__grid">
      <label>Status
        <PortalSelect label="Status" value={filters.status} disabled={optionsDisabled} aria-describedby={optionsDescribedBy} onChange={event => set('status', event.target.value)}>
          <option value="">All statuses</option>
          {options.statuses.map(status => <option key={status} value={status}>{status}</option>)}
        </PortalSelect>
      </label>
      {showAdvisorFilter && <label>Advisor
        <PortalSelect label="Advisor" value={filters.advisorId} disabled={optionsDisabled} aria-describedby={optionsDescribedBy} onChange={event => set('advisorId', event.target.value)}>
          <option value="">All advisors</option>
          <option value="unassigned">No advisor assigned</option>
          {options.advisors.map(advisor => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
        </PortalSelect>
      </label>}
      <label>Course
        <PortalSelect label="Course" value={filters.courseId} disabled={optionsDisabled} aria-describedby={optionsDescribedBy} onChange={event => set('courseId', event.target.value)}>
          <option value="">All courses</option>
          {options.courses.map(course => <option key={course.id} value={course.id}>{course.code} – {course.name}</option>)}
        </PortalSelect>
      </label>
      <label>Submitted from
        <input type="date" value={filters.submittedFrom} max={filters.submittedTo || undefined}
          onChange={event => set('submittedFrom', event.target.value)} />
      </label>
      <label>Submitted to
        <input type="date" value={filters.submittedTo} min={filters.submittedFrom || undefined}
          onChange={event => set('submittedTo', event.target.value)} />
      </label>
    </div>
    <button type="button" className="secondary" disabled={!active} onClick={onClear}>Clear filters</button>
  </section>;
}
