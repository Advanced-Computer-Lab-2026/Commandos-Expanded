import TableDetailRow from '../layout/TableDetailRow';
import './registeredCourses.css';

// Columns: course code, course name, assigned slots (Edit Slots), credit hours. Credit hours sit last, at the right edge,
// so the total in the footer lines up with every course's hours.
export default function RegisteredCoursesList({ courses = [], totalRegisteredHours = 0, onSelectCourse }) {
  if (!courses.length) return <div className="resource-state"><p>No courses are registered in your current schedule.</p></div>;

  return <div className="data-card registered-courses-card">
    <table className="registered-courses-table">
      <caption>Registered courses and credit hours</caption>
      <thead><tr>
        <th scope="col">Course code</th><th scope="col">Course name</th><th scope="col" className="rc-action">Assigned slots</th><th scope="col" className="rc-hours">Credit hours</th>
      </tr></thead>
      <tbody>{courses.map(course => <TableDetailRow key={course.id}>
        <td>{course.courseCode}</td>
        <td>{course.courseName}</td>
        <td className="rc-action"><button data-row-detail-action type="button" className="secondary rc-edit" onClick={() => onSelectCourse(course)} aria-label={`Edit slots for ${course.courseCode}`}>Edit Slots</button></td>
        <td className="rc-hours">{course.creditHours}</td>
      </TableDetailRow>)}</tbody>
      <tfoot><tr><th scope="row" colSpan={3}>Total registered credit hours</th><td className="rc-hours">{totalRegisteredHours}</td></tr></tfoot>
    </table>
  </div>;
}
