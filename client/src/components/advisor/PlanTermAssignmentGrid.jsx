import PortalState from '../layout/PortalState';
import { Link } from 'react-router-dom';
import PortalSelect from '../common/PortalSelect';
import { useId, useState } from 'react';
import { autoAssignGraduationPlan } from '../../utils/autoAssignGraduationPlan';
import UnresolvedPlanExitExams from './UnresolvedPlanExitExams';
const keyOf = term => `${term.academicYear}:${term.termSeason}`;
const idOf = item => String(item.course?._id ?? item.course);

export default function PlanTermAssignmentGrid({ context, termsPlan, onChange, disabled = false, actions }) {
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
  const visibleCourses = taughtCourses.filter(course => `${course.code} ${course.name}`.toLowerCase().includes(search.toLowerCase()));
  const assignedCount = context.remainingCourses.length - unassigned.length;
  return <fieldset disabled={disabled} className="plan-workspace plan-context-workspace"><legend className="sr-only">Assign remaining courses</legend>
    <UnresolvedPlanExitExams context={context} termsPlan={termsPlan} />
    <div className="plan-progress-band" role="status"><strong>{context.remainingCourses.length} remaining courses</strong><span>{assignedCount} assigned</span><span>{unassigned.length} unassigned</span></div>
    <div className="plan-planning-columns">
      <section className="plan-course-table-section" aria-labelledby={`${sectionId}-courses`}>
        <h3 id={`${sectionId}-courses`}>Remaining courses</h3>
        <label className="plan-course-search">Find a course<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Find course by code or name" /></label>
        {taughtCourses.length ? <div className="table-scroll"><table className="plan-assignment-table">
          <caption className="sr-only">Remaining courses and planned terms</caption>
          <thead><tr><th>Course</th><th>Credits</th><th>Offering</th><th>Planned term</th></tr></thead>
          <tbody>{visibleCourses.map(course => {
            const index = context.terms.findIndex(term => (termsPlan.find(item => keyOf(item) === keyOf(term))?.courses || []).some(item => idOf(item) === course.id));
            return <tr key={course.id}>
              <td data-label="Course"><strong>{course.code}</strong><span className="plan-course-name">{course.name}</span>
                {course.isFailed && <span className="plan-course-result">Failed course</span>}
                <details className="plan-prerequisites"><summary>Prerequisites</summary><p>{course.prerequisiteCodes.join(', ') || 'None'}</p></details>
                {!course.availableTerms?.length && <p className="plan-offering-warning">No published offering in the next three terms.</p>}
              </td>
              <td data-label="Credit hours">{course.creditHours}</td><td data-label="Offering">{course.offeringSeason}</td>
              <td data-label="Planned term"><PortalSelect aria-label={`Term for ${course.code}`} disabled={disabled} value={index < 0 ? '' : String(index)} onChange={event => assign(course.id,event.target.value)}>
                <option value="">Unassigned</option>{context.terms.map((term,i) => <option key={keyOf(term)} value={i}>{term.termSeason} {term.academicYear}{!course.availableTerms?.includes(keyOf(term)) ? ' · No published offering' : ''}</option>)}
              </PortalSelect><small className="plan-exam-status">Exit exam: no approval</small></td>
            </tr>;
          })}</tbody>
        </table>{!visibleCourses.length && <PortalState tone="filtered" compact title="No matching courses" description="Try a different course code or name." />}</div>
          : <p className="plan-empty-message">{approvedExams.length ? 'All remaining courses are covered by approved exit exams.' : 'No remaining courses to assign.'}</p>}
      </section>
      <aside className="plan-allocation" aria-labelledby={`${sectionId}-allocation`}>
        <h3 id={`${sectionId}-allocation`}>Term allocation</h3>
        {context.terms.map(term => {
          const hours = hoursFor(term), overLimit = hours > term.creditHourLimit;
          return <section className={`plan-allocation-term${overLimit ? ' is-over-limit' : ''}`} key={keyOf(term)}>
            <div><h4>{term.termSeason} {term.academicYear}</h4><span>{hours} / {term.creditHourLimit} hours</span></div>
            <meter min="0" max={Math.max(1,term.creditHourLimit)} value={Math.min(hours, Math.max(1,term.creditHourLimit))} aria-label={`${term.termSeason} ${term.academicYear} credit hours`} />
            <p>{regularCoursesFor(term).length ? `${regularCoursesFor(term).length} ${regularCoursesFor(term).length === 1 ? 'course' : 'courses'} · ${hours} taught hours` : 'No taught courses assigned.'}</p>
            {overLimit && <p className="plan-warning" role="alert">Credit-hour limit exceeded: {term.termSeason} {term.academicYear}.</p>}
          </section>;
        })}
      </aside>
    </div>
    <div className="plan-readiness-row">
      <section className="plan-context-readiness" aria-labelledby={`${sectionId}-readiness`}>
        <h3 id={`${sectionId}-readiness`}>Plan readiness</h3>
        <p className={unassigned.length ? 'plan-warning' : 'plan-ready-message'}>{unassigned.length ? `${unassigned.length} ${unassigned.length === 1 ? 'course still needs' : 'courses still need'} a term. You can save an unfinished private draft.` : 'All courses are covered. Server validation still checks offerings, prerequisites, limits and exit-exam approvals.'}</p>
        <details className="plan-rules"><summary>Planning rules</summary><p>{context.notice}</p><p>Assigned taught hours: {context.terms.reduce((sum,term) => sum+hoursFor(term),0)}. Submit saved drafts from My Private Plans after validation.</p></details>
        {autoResult && <div className="plan-auto-result" role="status"><p>{autoResult.unassignedCourses.length
          ? `Assigned ${context.remainingCourses.length - autoResult.unassignedCourses.length} of ${context.remainingCourses.length} courses. Still unassigned: ${autoResult.unassignedCourses.map(course => course.code).join(', ')}.`
          : 'All remaining courses assigned. Review the plan, then save.'}</p>
          {!!autoResult.unassignedCourses.length && <p>{autoResult.searchLimited ? 'Search limit reached. Review unassigned courses manually.' : 'The remaining courses cannot all fit the available terms. Check published offerings, prerequisite order and hour limits.'}</p>}</div>}
        {!!obsolete.length && <PortalState tone="error" compact title="Some assignments are no longer eligible" actionLabel="Remove outdated assignments" onAction={() => onChange(termsPlan.map(term => ({...term,courses:term.courses.filter(item => byId.has(idOf(item)))})))} />}
      </section>
      <section className="plan-context-exams" aria-label="Approved exit exams"><h3>Approved exit exam</h3>
        {approvedExams.length ? approvedExams.map(course => <article key={course.id}><strong>{course.code} · {course.name}</strong><p>{course.creditHours} credit hours · Coordinator approved</p></article>) : <PortalState compact title="No approved exit exams" />}
        <p>Approved exit-exam credits: {examHours}. These require no semester placement and do not count toward taught-hour limits.</p>
        <Link to={`/advisor/exit-exams?student=${encodeURIComponent(context.student.id)}`}>Request exit exam</Link>
      </section>
    </div>
    <footer className="plan-context-footer"><div><button type="button" className="secondary" disabled={disabled || !context.remainingCourses.length} onClick={autoAssign}>Auto-assign courses</button><p>Rebuilds all assignments using offerings, prerequisites and hour limits. Review before saving.</p></div>{actions}</footer>
  </fieldset>;
}
