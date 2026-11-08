/* Req 45: filter by request status, advisor, course and submission date. The advisor filter is for Coordinators. */
export default function SlotChangeFilterPanel({ filters, options, showAdvisorFilter, onChange, onClear }) {
  const set = (key, value) => onChange({ ...filters, [key]: value });
  const active = Object.values(filters).some(Boolean);

  return <section className="data-card sc-filters" aria-label="Request filters">
    <div className="sc-filters__grid">
      <label>Status
        <select value={filters.status} onChange={event => set('status', event.target.value)}>
          <option value="">All statuses</option>
          {options.statuses.map(status => <option key={status} value={status}>{status}</option>)}
        </select>
      </label>
      {showAdvisorFilter && <label>Advisor
        <select value={filters.advisorId} onChange={event => set('advisorId', event.target.value)}>
          <option value="">All advisors</option>
          <option value="unassigned">No advisor assigned</option>
          {options.advisors.map(advisor => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
        </select>
      </label>}
      <label>Course
        <select value={filters.courseId} onChange={event => set('courseId', event.target.value)}>
          <option value="">All courses</option>
          {options.courses.map(course => <option key={course.id} value={course.id}>{course.code} – {course.name}</option>)}
        </select>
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
