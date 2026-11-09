export default function GradPlanTimeline({ termsPlan = [] }) {
  if (!termsPlan.length) return <p>No term assignments are recorded in this accepted plan.</p>;
  return <ol aria-label="Accepted graduation-plan terms" style={{ paddingLeft: 24 }}>
    {termsPlan.map((term, index) => <li key={term.id || `${term.academicYear}:${term.termSeason}:${index}`} style={{ marginBottom: 24 }}>
      <h3>{term.termSeason} {term.academicYear}</h3>
      <p>Total credit hours: <strong>{term.totalCreditHours ?? 'Unavailable'}</strong></p>
      {term.courses.length ? <div className="table-scroll"><table>
        <caption className="sr-only">Courses for {term.termSeason} {term.academicYear}</caption>
        <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Completion route</th></tr></thead>
        <tbody>{term.courses.map((course, courseIndex) => <tr key={course.id || `${course.courseCode}:${courseIndex}`}>
          <td><strong>{course.courseCode}</strong>{course.courseName && <p>{course.courseName}</p>}</td>
          <td>{course.creditHours ?? 'Unavailable'}</td><td>{course.isExitExam ? 'Approved exit exam' : 'Course attendance'}</td>
        </tr>)}</tbody>
      </table></div> : <p>No courses assigned in this term.</p>}
    </li>)}
  </ol>;
}
