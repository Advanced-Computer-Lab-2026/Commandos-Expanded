import PortalState from '../layout/PortalState';
export default function GradPlanTimeline({ termsPlan = [] }) {
  if (!termsPlan.length) return <PortalState compact title="No term assignments" description="This accepted plan has no recorded term assignments." />;
  const exitExams = termsPlan.flatMap(term => term.courses).filter(course => course.isExitExam);
  const taughtTerms = termsPlan.map(term => ({ ...term, courses: term.courses.filter(course => !course.isExitExam) })).filter(term => term.courses.length);
  return <>
    {exitExams.length > 0 && <section className="plan-approved-exams" aria-label="Approved exit exams"><h3>Approved exit exam</h3>
      <ul>{exitExams.map((course, index) => <li key={course.id || index}><strong>{course.courseCode}</strong>{course.courseName ? ` · ${course.courseName}` : ''} · {course.creditHours} credit hours</li>)}</ul>
      <p>No Winter, Spring or Summer placement is required for these approved exit-exam courses.</p>
    </section>}
    {taughtTerms.length > 0 && <ol aria-label="Accepted graduation-plan terms" style={{ paddingLeft: 24 }}>
    {taughtTerms.map((term, index) => <li key={term.id || `${term.academicYear}:${term.termSeason}:${index}`} style={{ marginBottom: 24 }}>
      <h3>{term.termSeason} {term.academicYear}</h3>
      <p>Taught credit hours: <strong>{term.courses.reduce((sum, course) => sum + (course.creditHours || 0), 0)}</strong></p>
      {term.courses.length ? <div className="table-scroll"><table>
        <caption className="sr-only">Courses for {term.termSeason} {term.academicYear}</caption>
        <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Completion route</th></tr></thead>
        <tbody>{term.courses.map((course, courseIndex) => <tr key={course.id || `${course.courseCode}:${courseIndex}`}>
          <td><strong>{course.courseCode}</strong>{course.courseName && <p>{course.courseName}</p>}</td>
          <td>{course.creditHours ?? 'Unavailable'}</td><td>{course.isExitExam ? 'Approved exit exam' : 'Course attendance'}</td>
        </tr>)}</tbody>
      </table></div> : <PortalState compact title="No courses assigned for this term" />}
    </li>)}
  </ol>}
  </>;
}
