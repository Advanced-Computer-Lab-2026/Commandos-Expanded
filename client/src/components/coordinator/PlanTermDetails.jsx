import { useState } from 'react';
import PortalState from '../layout/PortalState';

const termTitle = term => `${term.termSeason ?? 'Term'} ${term.academicYear ?? ''}`.trim();

// The submitted snapshot is supplied by the existing governance endpoint.
export default function PlanTermDetails({ plan }) {
  const [selected, setSelected] = useState(0);
  const exams = (plan.termsPlan || []).flatMap(term => term.courses || []).filter(course => course.isExitExam);
  const terms = (plan.termsPlan || []).map(term => ({ ...term, courses: (term.courses || []).filter(course => !course.isExitExam) })).filter(term => term.courses.length);
  const index = Math.min(selected, Math.max(0, terms.length - 1));
  const term = terms[index];
  const showNames = term?.courses.some(course => course.courseName || course.course?.name);
  if (plan.snapshotUnavailable) return <PortalState title="Earlier snapshot unavailable" description="The earlier submission details were not recorded. Current private-draft changes remain private." />;
  return <>
    {terms.length > 0 ? <>
      <div className="plan-term-picker" role="group" aria-label="Choose a planned term">
        {terms.map((item, itemIndex) => <button key={item._id || `${termTitle(item)}-${itemIndex}`} type="button" className={index === itemIndex ? 'primary' : 'secondary'} aria-pressed={index === itemIndex} onClick={() => setSelected(itemIndex)}>{termTitle(item)}</button>)}
      </div>
      <div className="plan-term-summary"><h3>{termTitle(term)}</h3><span>{term.courses.reduce((sum, course) => sum + (Number(course.creditHours) || 0), 0)} taught credits</span></div>
      <div className="table-scroll"><table className="plan-course-table"><caption className="sr-only">Courses for {termTitle(term)}</caption><thead><tr><th scope="col">Course</th>{showNames && <th scope="col">Name</th>}<th scope="col">Credits</th></tr></thead><tbody>
        {term.courses.map((course, courseIndex) => <tr key={course._id || `${course.courseCode}-${courseIndex}`}><td><strong>{course.courseCode || course.course?.code || 'Course'}</strong></td>{showNames && <td>{course.courseName || course.course?.name || 'Not recorded'}</td>}<td>{course.creditHours ?? '—'}</td></tr>)}
      </tbody></table></div>
    </> : <PortalState title="No taught courses" description={exams.length ? 'The recorded plan contains approved exit exams with no semester placement.' : 'No planned terms are listed.'} />}
    {exams.length > 0 && <details className="portal-detail-section"><summary>Approved exit exams ({exams.length})</summary><p>No semester placement is required for these courses.</p><ul>{exams.map((course, courseIndex) => <li key={course._id || courseIndex}>{course.courseCode || 'Course'} · {course.creditHours ?? '—'} credits</li>)}</ul></details>}
  </>;
}
