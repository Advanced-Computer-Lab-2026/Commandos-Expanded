export default function RegisteredCoursesList({ courses = [], totalRegisteredHours = 0, onSelectCourse }) {
  if (!courses.length) return <div className="resource-state"><p>No courses are registered in your current schedule.</p></div>;

  return <div className="data-card" style={{ overflowX: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
      <caption style={{ textAlign: 'left', padding: 20, fontWeight: 600 }}>Registered courses and credit hours</caption>
      <thead><tr><th scope="col">Course code</th><th scope="col">Course name</th><th scope="col">Credit hours</th><th scope="col">Assigned slots</th></tr></thead>
      <tbody>{courses.map(course => <tr key={course.id}>
        <td style={{ padding: 16 }}>{course.courseCode}</td>
        <td style={{ padding: 16 }}>{course.courseName}</td>
        <td style={{ padding: 16 }}>{course.creditHours}</td>
        <td style={{ padding: 16 }}><button type="button" className="secondary" onClick={() => onSelectCourse(course)} aria-label={`View assigned slots for ${course.courseCode}`}>View details</button></td>
      </tr>)}</tbody>
      <tfoot><tr><th scope="row" colSpan={2} style={{ padding: 16 }}>Total registered credit hours</th><td style={{ padding: 16, fontWeight: 700 }}>{totalRegisteredHours}</td><td /></tr></tfoot>
    </table>
  </div>;
}
