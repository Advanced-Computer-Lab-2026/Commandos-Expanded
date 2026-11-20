import DetailTabs from '../layout/DetailTabs';
import SearchAndFilterBar from '../layout/SearchAndFilterBar';
import ToolbarSearch from '../layout/ToolbarSearch';
import PortalSelect from '../common/PortalSelect';
import { useState } from 'react';
import { autoAssignGraduationPlan } from '../../utils/autoAssignGraduationPlan';
const keyOf = term => `${term.academicYear}:${term.termSeason}`;
const idOf = item => String(item.course?._id ?? item.course);

export default function PlanTermAssignmentGrid({ context, termsPlan, onChange, disabled = false }) {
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
  function courseRow(course, index) {
    const planned = assignments.find(item => idOf(item) === course.id);
    return <tr key={course.id}>
      <td><strong title={`Prerequisites: ${course.prerequisiteCodes.join(', ') || 'None'}`}>{course.code}</strong><span className="cell-subtitle">{course.name}</span></td>
      <td>{course.creditHours}</td><td>{course.offeringSeason}{!course.availableTerms?.length && <span className="cell-subtitle plan-warning">No published offering</span>}</td>
      <td><label><span className="sr-only">Planned term for {course.code}</span><PortalSelect aria-label={`Term for ${course.code}`} value={index < 0 ? '' : String(index)} onChange={event => assign(course.id,event.target.value)}><option value="">Unassigned</option>{context.terms.map((term,i) => <option key={keyOf(term)} value={i}>{term.termSeason} {term.academicYear}{!course.availableTerms?.includes(keyOf(term)) ? ' - No published offering' : ''}</option>)}</PortalSelect></label></td>
      <td>{course.exitExamApproved ? <label className="plan-exam"><input type="checkbox" disabled={index < 0} checked={planned?.isExitExam === true} onChange={event => assign(course.id,String(index),event.target.checked)} />Use approved exit exam</label> : 'Not approved'}</td>
    </tr>;
  }
  const courseTable = (courses, index) => <div className="table-scroll"><table><thead><tr><th>Course</th><th>Credits</th><th>Offering</th><th>Planned term</th><th>Exit exam</th></tr></thead><tbody>{courses.map(course => courseRow(course, index))}{!courses.length && <tr><td colSpan={5}>No courses in this view.</td></tr>}</tbody></table></div>;
  return <fieldset disabled={disabled} className="plan-workspace"><legend className="sr-only">Assign remaining courses</legend>
    <div className="plan-workspace-toolbar"><button type="button" className="secondary" disabled={disabled || !context.remainingCourses.length} title="Rebuild assignments using published offerings, prerequisites and credit limits." onClick={autoAssign}>Auto-assign all courses</button>
      <span>{assignments.length} assignments ? {unassigned.length} unassigned</span>
    </div>
    {autoResult && <p role="status">{autoResult.unassignedCourses.length ? `${autoResult.unassignedCourses.length} courses remain unassigned. Check offerings, prerequisites and limits.` : 'All courses assigned. Review the plan before saving.'}</p>}
    <DetailTabs label="Plan course assignments" tabs={[
      { id: 'unassigned', label: 'Unassigned', content: <>
        <SearchAndFilterBar search={<ToolbarSearch value={search} onChange={setSearch} onSearch={setSearch} label="Search remaining courses" placeholder="Course code or name" />} />
        {courseTable(unassigned.filter(course => `${course.code} ${course.name}`.toLowerCase().includes(search.toLowerCase())), -1)}
      </> },
      ...context.terms.map((term, index) => ({ id: keyOf(term), label: `${term.termSeason} ${term.academicYear}`, content: <>
        <p>{hoursFor(term)} of {term.creditHourLimit} taught credit hours{hoursFor(term) > term.creditHourLimit && <span className="plan-warning" role="alert"> - Limit exceeded</span>}</p>
        {courseTable(regularCoursesFor(term).map(item => byId.get(idOf(item))).filter(Boolean), index)}
      </> })),
      { id: 'exams', label: 'Approved exit exams', content: <div className="table-scroll"><table><thead><tr><th>Course</th><th>Credits</th><th>Coverage</th></tr></thead><tbody>{approvedExams.map(course => <tr key={course.id}><td>{course.code} ? {course.name}</td><td>{course.creditHours}</td><td>Coordinator approved; no semester placement required</td></tr>)}{!approvedExams.length && <tr><td colSpan={3}>No approved exit exams.</td></tr>}</tbody></table></div> },
      { id: 'readiness', label: 'Rules & readiness', content: <>    <aside className="plan-readiness" aria-label="Plan readiness"><h3>Validation & readiness</h3><details className="plan-rules"><summary>Planning rules</summary><p>{context.notice}</p></details><dl className="portal-summary-list"><div><dt>Remaining courses</dt><dd>{context.remainingCourses.length}</dd></div><div><dt>Unassigned</dt><dd>{unassigned.length}</dd></div><div><dt>Assigned taught hours</dt><dd>{context.terms.reduce((sum,term) => sum+hoursFor(term),0)}</dd></div></dl>
      {context.terms.filter(term => hoursFor(term)>term.creditHourLimit).map(term => <p className="plan-warning" role="alert" key={keyOf(term)}>Credit-hour limit exceeded: {term.termSeason} {term.academicYear}.</p>)}
      {!!obsolete.length && <div role="alert"><p>Some assignments are no longer remaining courses.</p><button type="button" className="text-button" onClick={() => onChange(termsPlan.map(term => ({...term,courses:term.courses.filter(item => byId.has(idOf(item)))})))}>Remove outdated assignments</button></div>}
      <p>Approved exit-exam credits: {examHours}. These require no semester placement and do not count toward taught-hour limits.</p>
      <p className="plan-warning">{unassigned.length ? `${unassigned.length} ${unassigned.length === 1 ? 'course remains' : 'courses remain'} unassigned. Private draft save is available.` : 'All courses are covered. Server validation still checks offerings, prerequisites, limits and exit-exam approvals.'}</p>
      <p>Submit saved drafts from My private drafts after validation.</p>
    </aside>
</> },
    ]} />
  </fieldset>;
}
