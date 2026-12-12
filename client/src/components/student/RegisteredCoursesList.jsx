import PortalState from '../layout/PortalState';
import './registeredCourses.css';

// Columns: course code, course name, assigned slots (Edit Slots), credit hours. Credit hours sit last, at the right edge,
// so the total in the footer lines up with every course's hours.
export default function RegisteredCoursesList({ courses = [], totalRegisteredHours = 0, onSelectCourse, viewOnly = false,
  canRequestCourseDrop = false, onRequestCourseDrop, courseDropRequests = {}, dropUnavailable = false }) {
  if (!courses.length) return <PortalState title="No registered courses" description="Your current schedule has no registered courses." />;

  return <div className="data-card registered-courses-card">
    <table className="registered-courses-table">
      <caption>Registered courses and credit hours</caption>
      <thead><tr>
        <th scope="col">Course code</th><th scope="col">Course name</th><th scope="col" className="rc-action">Assigned slots</th>{canRequestCourseDrop && <th scope="col">Course drop</th>}<th scope="col" className="rc-hours">Credit hours</th>
      </tr></thead>
      <tbody>{courses.map(course => <tr key={course.id}>
        <td>{course.courseCode}</td>
        <td>{course.courseName}</td>
        <td className="rc-action"><button type="button" className="secondary rc-edit" onClick={() => onSelectCourse(course)} aria-label={`${viewOnly ? 'View' : 'Edit'} slots for ${course.courseCode}`}>{viewOnly ? 'View Slots' : 'Edit Slots'}</button></td>
        {canRequestCourseDrop && <td><button type="button" className="rc-drop" disabled={dropUnavailable || courseDropRequests[course.id] === 'Pending'}
          onClick={() => onRequestCourseDrop(course)} aria-label={`Request to Drop Course ${course.courseCode}`}>
          {courseDropRequests[course.id] === 'Pending' ? 'Drop request pending' : 'Request to Drop Course'}
        </button></td>}
        <td className="rc-hours">{course.creditHours}</td>
      </tr>)}</tbody>
      <tfoot><tr><th scope="row" colSpan={canRequestCourseDrop ? 4 : 3}>Total registered credit hours</th><td className="rc-hours">{totalRegisteredHours}</td></tr></tfoot>
    </table>
  </div>;
}
