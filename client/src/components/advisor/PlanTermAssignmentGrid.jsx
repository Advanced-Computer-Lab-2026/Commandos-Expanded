import PortalSelect from '../common/PortalSelect';
import { useId, useState } from 'react';
import { autoAssignGraduationPlan } from '../../utils/autoAssignGraduationPlan';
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
  const taughtHours = context.terms.reduce((sum, term) => sum + hoursFor(term), 0);
  function autoAssign() {
    const result = autoAssignGraduationPlan(context);
    onChange(result.termsPlan);
    setAutoResult(result);
  }
  function courseRow(course, index) {
    const planned = assignments.find(item => idOf(item) === course.id);
    return <article className="plan-course" key={course.id}>
      <div className="plan-course-summary"><strong>{course.code} <span>{course.name}</span></strong>
        <p>{course.creditHours} credit hours · {course.offeringSeason}{course.prerequisiteCodes.length ? ` · Prerequisites: ${course.prerequisiteCodes.join(', ')}` : ''}</p>
        {!course.availableTerms?.length && <small className="plan-warning">No published offering in the next three terms.</small>}
      </div>
      <div className="plan-course-controls"><label>Term<PortalSelect aria-label={`Term for ${course.code}`} value={index < 0 ? '' : String(index)} onChange={event => assign(course.id,event.target.value)}><option value="">Unassigned</option>{context.terms.map((term,i) => <option key={keyOf(term)} value={i}>{term.termSeason} {term.academicYear}{!course.availableTerms?.includes(keyOf(term)) ? ' · No published offering' : ''}</option>)}</PortalSelect></label>
        {course.exitExamApproved && <label className="plan-exam"><input type="checkbox" disabled={index < 0} checked={planned?.isExitExam === true} onChange={event => assign(course.id,String(index),event.target.checked)} />Use approved exit exam</label>}
      </div>
    </article>;
  }
  return <fieldset disabled={disabled} className="plan-workspace"><legend className="sr-only">Assign remaining courses</legend>
    <section className="plan-readiness" aria-label="Plan at a glance"><h3>Plan at a glance</h3>
      <dl className="portal-summary-list"><div><dt>Remaining courses</dt><dd>{context.remainingCourses.length}</dd></div><div><dt>Unassigned</dt><dd>{unassigned.length}</dd></div><div><dt>Assigned taught hours</dt><dd>{taughtHours}</dd></div></dl>
      {context.terms.filter(term => hoursFor(term)>term.creditHourLimit).map(term => <p className="plan-warning" role="alert" key={keyOf(term)}>Credit-hour limit exceeded: {term.termSeason} {term.academicYear}.</p>)}
      {!!obsolete.length && <div role="alert"><p>Some assignments are no longer remaining courses.</p><button type="button" className="text-button" onClick={() => onChange(termsPlan.map(term => ({...term,courses:term.courses.filter(item => byId.has(idOf(item)))})))}>Remove outdated assignments</button></div>}
      <details className="plan-rules"><summary>Planning rules and next steps</summary><p>{context.notice}</p><p>Approved exit-exam credits: {examHours}. These need no term placement and do not count toward taught-hour limits.</p><p>Submit a saved draft from My private drafts after validation.</p></details>
    </section>
    <section className="plan-catalogue" aria-labelledby={`${sectionId}-unassigned`}><div className="plan-section-heading"><h3 id={`${sectionId}-unassigned`}>Unassigned courses <small>{unassigned.length}</small></h3>
      <button type="button" className="secondary-button" disabled={disabled || !context.remainingCourses.length} onClick={autoAssign}>Auto-assign courses</button></div>
      <p>Auto-assign uses offerings, prerequisites and hour limits. Review before saving.</p>
      {autoResult && <div role="status"><p>{autoResult.unassignedCourses.length
        ? `Assigned ${context.remainingCourses.length - autoResult.unassignedCourses.length} of ${context.remainingCourses.length} courses. Still unassigned: ${autoResult.unassignedCourses.map(course => course.code).join(', ')}.`
        : 'All remaining courses assigned. Review the plan, then save.'}</p>
        {!!autoResult.unassignedCourses.length && <p>{autoResult.searchLimited ? 'Search limit reached. Review unassigned courses manually.' : 'The remaining courses cannot all fit the available terms. Check published offerings, prerequisite order and hour limits.'}</p>}</div>}
      <label>Find a course<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Course code or name" /></label>
      <div className="plan-course-list">{unassigned.filter(course => `${course.code} ${course.name}`.toLowerCase().includes(search.toLowerCase())).map(course => courseRow(course,-1))}</div>
      {!unassigned.length && <p className="workspace-result-summary">All remaining courses are covered by term assignments or approved exit exams.</p>}
      {!!unassigned.length && !unassigned.some(course => `${course.code} ${course.name}`.toLowerCase().includes(search.toLowerCase())) && <p>No courses match this search.</p>}
    </section>
    <section className="plan-terms" aria-labelledby={`${sectionId}-terms`}>
      {approvedExams.length > 0 && <section className="plan-approved-exams" aria-label="Approved exit exams"><h3>Approved exit exams</h3>
        {approvedExams.map(course => <article key={course.id}><strong>{course.code} · {course.name}</strong><span>{course.creditHours} credit hours · No term placement needed</span></article>)}
      </section>}
      <h3 id={`${sectionId}-terms`}>Term assignments</h3><div className="plan-term-columns">{context.terms.map((term,index) => <section className="plan-term" key={keyOf(term)}><h4>{term.termSeason} {term.academicYear}<span>{hoursFor(term)} / {term.creditHourLimit} taught hours</span></h4>
      {context.remainingCourses.filter(course => !course.exitExamApproved && regularCoursesFor(term).some(item => idOf(item) === course.id)).map(course => courseRow(course,index))}
      {!regularCoursesFor(term).length && <p>No taught courses assigned to this term.</p>}
    </section>)}</div></section>
  </fieldset>;
}
