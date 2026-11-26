import PortalState from '../layout/PortalState';
import { useState } from 'react';
import { coursePlacementReason, planTermKey, plannedCourseId } from '../../utils/graduationPlanEligibility';

export default function GraduationPlanSeasonStep({ context, season, termsPlan, onChange, disabled }) {
  const [search, setSearch] = useState('');
  const term = context.terms.find(item => item.termSeason === season);
  if (!term) return <PortalState tone="info" compact title={`No ${season} term available`} description="There is no term for this season in the planning period." />;
  const selected = termsPlan.find(item => planTermKey(item) === planTermKey(term))?.courses || [];
  const selectedIds = new Set(selected.map(plannedCourseId));
  const selectedHours = selected.filter(item => !item.isExitExam && !context.remainingCourses.some(course => course.id === plannedCourseId(item) && course.exitExamApproved)).reduce((sum, item) => sum + (context.remainingCourses.find(course => course.id === plannedCourseId(item))?.creditHours || 0), 0);
  const courses = context.remainingCourses.filter(course => !course.exitExamApproved && (selectedIds.has(course.id) || !coursePlacementReason(context, termsPlan, course, term)))
    .filter(course => `${course.code} ${course.name}`.toLowerCase().includes(search.toLowerCase()));
  function toggle(course, checked) {
    if (checked && coursePlacementReason(context, termsPlan, course, term)) return;
    const next = context.terms.map(item => ({ academicYear:item.academicYear, termSeason:item.termSeason,
      courses: [...(termsPlan.find(row => planTermKey(row) === planTermKey(item))?.courses || [])] }));
    const target = next.find(item => planTermKey(item) === planTermKey(term));
    target.courses = target.courses.filter(item => plannedCourseId(item) !== course.id);
    if (checked) target.courses.push({ course:course.id, isExitExam:false });
    onChange(next);
  }
  return <section aria-label={`${season} course selection`}>
    <div className="plan-step-hours" role="status"><strong>{season} {term.academicYear}</strong><span>{selectedHours} / {term.creditHourLimit} credit hours</span><span>{Math.max(0, term.creditHourLimit - selectedHours)} hours remaining</span></div>
    <label className="plan-step-course-search">Find a course<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Course code or name" /></label>
    <div className="table-scroll"><table className="plan-step-courses"><caption className="sr-only">Eligible {season} courses</caption><thead><tr><th>Select</th><th>Course</th><th>Credit hours</th><th>Prerequisites</th></tr></thead>
      <tbody>{courses.map(course => {
        const reason = selectedIds.has(course.id) ? coursePlacementReason(context, termsPlan, course, term) : '';
        return <tr key={course.id}><td><input type="checkbox" aria-label={`Include ${course.code} in ${season}`} checked={selectedIds.has(course.id)} disabled={disabled} onChange={event => toggle(course, event.target.checked)} /></td>
          <td><strong>{course.code}</strong><span className="cell-subtitle">{course.name}</span>{course.isFailed && <span className="cell-subtitle">Failed course</span>}{reason && <span className="form-error">{reason}</span>}</td><td>{course.creditHours}</td><td>{course.prerequisiteCodes?.join(', ') || 'None'}</td></tr>;
      })}</tbody></table></div>
    {!courses.length && <PortalState compact title={`No eligible ${season} courses`} description="Eligibility depends on published offerings, prerequisites, existing selections and the term allowance." />}
  </section>;
}
