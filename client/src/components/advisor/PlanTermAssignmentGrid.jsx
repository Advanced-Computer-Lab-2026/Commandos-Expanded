import PortalSelect from '../common/PortalSelect';
import { useId, useState } from 'react';
import { autoAssignGraduationPlan } from '../../utils/autoAssignGraduationPlan';
import StatusBadge from '../layout/StatusBadge';
import './graduation-planner.css';
const keyOf = term => `${term.academicYear}:${term.termSeason}`;
const idOf = item => String(item.course?._id ?? item.course);

export default function PlanTermAssignmentGrid({ context, termsPlan, onChange, disabled = false }) {
  const sectionId = useId();
  const [search, setSearch] = useState('');
  const [autoResult, setAutoResult] = useState(null);
  const byId = new Map(context.remainingCourses.map(course => [course.id, course]));
  const assignments = termsPlan.flatMap(term => term.courses);
  const approvedExams = context.remainingCourses.filter(course => course.exitExamApproved);
  const unassigned = context.remainingCourses.filter(course => !course.exitExamApproved && !assignments.some(item => idOf(item) === course.id));
  const obsolete = assignments.filter(item => !byId.has(idOf(item)));
  function assign(courseId, destination, exitExam) {
    setAutoResult(null);
    const previous = assignments.find(item => idOf(item) === courseId);
    const updated = context.terms.map(term => ({ ...term, courses: (termsPlan.find(item => keyOf(item) === keyOf(term))?.courses || []).filter(item => idOf(item) !== courseId) }));
    if (destination !== '') updated[Number(destination)].courses.push({ course: courseId, isExitExam: exitExam ?? previous?.isExitExam ?? false });
    onChange(updated.map(({ academicYear, termSeason, courses }) => ({ academicYear, termSeason, courses })));
  }
  const regularCoursesFor = term => (termsPlan.find(item => keyOf(item) === keyOf(term))?.courses || []).filter(item => !byId.get(idOf(item))?.exitExamApproved);
  const hoursFor = term => regularCoursesFor(term).filter(item => !item.isExitExam).reduce((sum,item) => sum + (byId.get(idOf(item))?.creditHours || 0), 0);
  const examHours = approvedExams.reduce((sum,course) => sum + course.creditHours, 0);
  function autoAssign() {
    const result = autoAssignGraduationPlan(context);
    onChange(result.termsPlan);
    setAutoResult(result);
  }
  const taughtCourses = context.remainingCourses.filter(course => !course.exitExamApproved);
  const matches = taughtCourses.filter(course => `${course.code} ${course.name}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <fieldset disabled={disabled} className="graduation-planner"><legend className="sr-only">Assign remaining courses</legend>
    <section className="planner-course-area" aria-labelledby={`${sectionId}-courses`}>
      <div className="planner-toolbar">
        <label htmlFor={`${sectionId}-search`} className="sr-only">Find a course</label>
        <input id={`${sectionId}-search`} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search course code or name" />
        <button type="button" className="secondary" disabled={disabled || !context.remainingCourses.length} onClick={autoAssign} title="Rebuild all term assignments using offerings, prerequisites and credit limits">Auto-assign all courses</button>
      </div>
      {autoResult && <p className="planner-auto-result" role="status">{autoResult.unassignedCourses.length
        ? autoResult.searchLimited ? 'Search limit reached. Assign remaining courses manually.' : 'Auto-assignment finished. Review unassigned courses and available offerings.'
        : 'Auto-assignment finished. Review the plan before saving.'}</p>}
      <div className="planner-table-heading"><h3 id={`${sectionId}-courses`}>Course assignments</h3><span>{taughtCourses.length} courses</span></div>
      <div className="planner-table-scroll" tabIndex={0} role="region" aria-label="Course assignments table">
        <table role="table" className="planner-course-table"><caption className="sr-only">Assign each remaining course to a planning term</caption><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Course</th><th role="columnheader" scope="col">Credits</th><th role="columnheader" scope="col">Availability</th><th role="columnheader" scope="col">Planned term</th></tr></thead>
          <tbody role="rowgroup">{matches.map(course => {
            const index = context.terms.findIndex(term => regularCoursesFor(term).some(item => idOf(item) === course.id));
            const unavailable = !course.availableTerms?.length;
            const missingSelectedOffering = index >= 0 && !course.availableTerms?.includes(keyOf(context.terms[index]));
            return <tr role="row" key={course.id}>
              <td role="cell"><strong>{course.code}</strong><span className="planner-course-name">{course.name}</span><details className="planner-course-details"><summary>Course details</summary><p>Prerequisites: {course.prerequisiteCodes.join(', ') || 'None'}</p><p>Exit exam: no approval</p></details></td>
              <td role="cell" data-label="Credits" className="planner-credits">{course.creditHours}</td>
              <td role="cell" data-label="Availability">{unavailable ? <StatusBadge tone="warning">No offering</StatusBadge> : <span>{course.offeringSeason}</span>}{(unavailable || missingSelectedOffering) && <small className="planner-offering-warning">{unavailable ? 'Not published for these terms' : 'No offering in selected term'}</small>}</td>
              <td role="cell" data-label="Planned term"><PortalSelect aria-label={`Term for ${course.code}`} disabled={disabled} value={index < 0 ? '' : String(index)} onChange={event => assign(course.id,event.target.value)}><option value="">Unassigned</option>{context.terms.map((term,i) => <option key={keyOf(term)} value={i}>{term.termSeason} {term.academicYear}{!course.availableTerms?.includes(keyOf(term)) ? ' · No published offering' : ''}</option>)}</PortalSelect></td>
            </tr>;
          })}</tbody></table>
        {!matches.length && <div className="planner-empty" role="status"><strong>{taughtCourses.length ? 'No matching courses' : 'No taught courses to assign'}</strong><p>{taughtCourses.length ? 'Try another course code or name.' : 'Any approved exit exams are covered separately.'}</p>{search && <button type="button" className="secondary" onClick={() => setSearch('')}>Clear search</button>}</div>}
      </div>
    </section>
    <aside className="planner-summary" aria-label="Plan summary">
      <h3>Plan summary</h3>
      <div className="planner-coverage" role="status"><StatusBadge tone={unassigned.length ? 'warning' : 'success'}>{unassigned.length ? `${unassigned.length} unassigned` : 'All courses covered'}</StatusBadge><p>{unassigned.length ? 'Assign a term or save an unfinished draft.' : 'Ready for server validation.'}</p></div>
      <div className="planner-term-totals">{context.terms.map(term => <section key={keyOf(term)} aria-label={`${term.termSeason} ${term.academicYear} summary`}>
        <h4>{term.termSeason} <small>{term.academicYear}</small></h4><p className="planner-hour-total"><strong>{hoursFor(term)} / {term.creditHourLimit}</strong><span>taught hours</span></p>
        {hoursFor(term) > term.creditHourLimit && <p className="plan-warning" role="alert">Credit-hour limit exceeded</p>}
      </section>)}</div>
      {!!approvedExams.length && <details className="planner-exam-summary"><summary>Approved exit exams · {examHours} credits</summary><p>Covered without a term assignment; excluded from taught-hour limits.</p><ul>{approvedExams.map(course => <li key={course.id}><strong>{course.code}</strong> · {course.name} · {course.creditHours} credits</li>)}</ul></details>}
      {!!obsolete.length && <div className="planner-obsolete" role="alert"><p>Some assignments are no longer remaining courses.</p><button type="button" className="secondary" onClick={() => onChange(termsPlan.map(term => ({...term,courses:term.courses.filter(item => byId.has(idOf(item)))})))}>Remove outdated assignments</button></div>}
      <details className="planner-help"><summary>Planning rules & help</summary><p>{context.notice}</p><p>Auto-assign replaces current assignments using published offerings, prerequisites and credit limits.</p><p>Complete drafts are validated by the server. Submit saved drafts from Private drafts.</p></details>
    </aside>
  </fieldset>;
}
