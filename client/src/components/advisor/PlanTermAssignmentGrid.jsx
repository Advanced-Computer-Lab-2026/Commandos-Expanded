import PortalSelect from '../common/PortalSelect';
import RecordTabs from '../layout/RecordTabs';
import './planAssignment.css';
import { useId, useState } from 'react';
import { autoAssignGraduationPlan } from '../../utils/autoAssignGraduationPlan';
const keyOf = term => `${term.academicYear}:${term.termSeason}`;
const idOf = item => String(item.course?._id ?? item.course);

export default function PlanTermAssignmentGrid({ context, termsPlan, onChange, disabled = false }) {
  const searchId = useId();
  const [search, setSearch] = useState('');
  const [autoResult, setAutoResult] = useState(null);
  const byId = new Map(context.remainingCourses.map(course => [course.id, course]));
  const assignments = termsPlan.flatMap(term => term.courses);
  const approvedExams = context.remainingCourses.filter(course => course.exitExamApproved);
  const unassigned = context.remainingCourses.filter(course => !course.exitExamApproved && !assignments.some(item => idOf(item) === course.id));
  const obsolete = assignments.filter(item => !byId.has(idOf(item)));
  const unavailable = context.remainingCourses.filter(course => !course.exitExamApproved && !course.availableTerms?.length);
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
        <p>{course.creditHours} credits · {course.offeringSeason}{!course.availableTerms?.length && <span className="plan-offering-tag"> · Not offered</span>}</p>
        {!!course.prerequisiteCodes.length && <details className="plan-prerequisites"><summary>Prerequisites</summary><p>{course.prerequisiteCodes.join(', ')}</p></details>}
      </div>
      <div className="plan-course-controls"><label><span className="sr-only">Term</span><PortalSelect disabled={disabled} aria-label={`Term for ${course.code}`} value={index < 0 ? '' : String(index)} onChange={event => assign(course.id,event.target.value)}><option value="">Unassigned</option>{context.terms.map((term,i) => <option key={keyOf(term)} value={i}>{term.termSeason} {term.academicYear}{!course.availableTerms?.includes(keyOf(term)) ? ' · Not offered' : ''}</option>)}</PortalSelect></label>
        {course.exitExamApproved && <label className="plan-exam"><input type="checkbox" disabled={index < 0} checked={planned?.isExitExam === true} onChange={event => assign(course.id,String(index),event.target.checked)} />Use approved exit exam</label>}
      </div>
    </article>;
  }
  const matchesSearch = course => `${course.code} ${course.name}`.toLowerCase().includes(search.toLowerCase());
  function courseList(courses, index) {
    const visible = courses.filter(matchesSearch);
    return <div className="plan-course-list">{visible.map(course => courseRow(course,index))}{!visible.length && <p className="plan-empty">{courses.length ? 'No matching courses.' : index < 0 ? 'All courses assigned.' : 'No courses assigned yet.'}</p>}</div>;
  }
  const tabs = [{ id: 'unassigned', label: `Unassigned (${unassigned.length})`, content: courseList(unassigned, -1) },
    ...context.terms.map((term,index) => ({ id: keyOf(term), label: `${term.termSeason} ${term.academicYear}`, content: <><p className="plan-term-total"><strong>{hoursFor(term)} / {term.creditHourLimit}</strong> taught credits</p>{courseList(context.remainingCourses.filter(course => !course.exitExamApproved && regularCoursesFor(term).some(item => idOf(item) === course.id)), index)}</> })),
    ...(approvedExams.length ? [{ id: 'exams', label: `Exit exams (${approvedExams.length})`, content: <><p className="plan-term-total">{examHours} approved credits · No term needed</p>{approvedExams.filter(matchesSearch).map(course => <article className="plan-exam-row" key={course.id}><strong>{course.code}</strong><span>{course.name}</span><span>{course.creditHours} credits</span></article>)}</> }] : [])];
  return <fieldset disabled={disabled} className="plan-workspace plan-assignment-editor"><legend className="sr-only">Assign remaining courses</legend>
    <div className="plan-overview"><p><strong>{context.remainingCourses.length - unassigned.length} / {context.remainingCourses.length}</strong> courses covered <span>{taughtHours} taught credits</span></p>
      <details className="plan-help"><summary>Planning help</summary><p>{context.notice}</p><p>Auto-assign rebuilds the plan using offerings, prerequisites and hour limits. Review before saving.</p><p>Save draft allows unfinished plans. Validate &amp; save checks the complete plan. Submit saved drafts from My private drafts.</p></details>
    </div>
    {!!unavailable.length && <details className="plan-offering-notice"><summary>{unavailable.length} {unavailable.length === 1 ? 'course has' : 'courses have'} no published offering</summary><p>{unavailable.map(course => course.code).join(', ')}: no offering in the next three terms. Check availability before validating.</p></details>}
    {context.terms.filter(term => hoursFor(term)>term.creditHourLimit).map(term => <p className="plan-warning" role="alert" key={keyOf(term)}>Credit limit exceeded: {term.termSeason} {term.academicYear}.</p>)}
    {!!obsolete.length && <div role="alert"><p>Some assignments are no longer remaining courses.</p><button type="button" className="secondary" onClick={() => onChange(termsPlan.map(term => ({...term,courses:term.courses.filter(item => byId.has(idOf(item)))})))}>Remove outdated assignments</button></div>}
    <div className="plan-editor-toolbar"><label className="sr-only" htmlFor={searchId}>Find a course</label><input id={searchId} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a course" />
      <button type="button" className="secondary" disabled={disabled || !context.remainingCourses.length} onClick={autoAssign}>Auto-assign</button></div>
    {autoResult && <div className="plan-auto-result" role="status">{autoResult.unassignedCourses.length ? `${autoResult.unassignedCourses.length} courses still need a term.` : 'All courses covered. Review the terms before saving.'}
      {!!autoResult.unassignedCourses.length && <details><summary>Why?</summary><p>{autoResult.unassignedCourses.map(course => course.code).join(', ')}. {autoResult.searchLimited ? 'Search limit reached; assign these manually.' : 'Check offerings, prerequisite order and credit limits.'}</p></details>}</div>}
    <RecordTabs label="Plan courses by term" tabs={tabs} />
  </fieldset>;
}
