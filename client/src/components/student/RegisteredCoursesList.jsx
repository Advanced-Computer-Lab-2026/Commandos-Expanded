import './registeredCourses.css';

// The complete course row opens the existing assigned-slots modal.
export default function RegisteredCoursesList({ courses = [], totalRegisteredHours = 0, onSelectCourse }) {
  if (!courses.length) return <div className="resource-state"><p>No courses are registered in your current schedule.</p></div>;

  return <div className="data-card registered-courses-card">
    <table className="registered-courses-table">
      <caption>Registered courses and credit hours</caption>
      <thead><tr>
        <th scope="col">Course code</th><th scope="col">Course name</th><th scope="col" className="rc-hours">Credit hours</th>
      </tr></thead>
      <tbody>{courses.map(course => <tr key={course.id} className="rc-openable-row" tabIndex={0} aria-label={`View assigned slots for ${course.courseCode}`} onClick={() => onSelectCourse(course)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelectCourse(course); } }}>
        <td>{course.courseCode}</td>
        <td>{course.courseName}</td>
        <td className="rc-hours">{course.creditHours}</td>
      </tr>)}</tbody>
      <tfoot><tr><th scope="row" colSpan={2}>Total registered credit hours</th><td className="rc-hours">{totalRegisteredHours}</td></tr></tfoot>
    </table>
  </div>;
}
