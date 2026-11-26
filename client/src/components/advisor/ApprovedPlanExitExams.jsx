import StatusBadge from '../layout/StatusBadge';
import './approvedPlanExitExams.css';

export default function ApprovedPlanExitExams({ courses }) {
  if (!courses.length) return null;
  return <section className="approved-plan-exams" aria-label="Approved exit exams">
    <h3>Approved exit exams</h3>
    <div className="table-scroll"><table>
      <caption className="sr-only">Approved exit-exam courses included in the graduation plan</caption>
      <thead><tr><th scope="col">Course code</th><th scope="col">Course name</th><th scope="col">Credit hours</th><th scope="col">Plan entry</th></tr></thead>
      <tbody>{courses.map((course, index) => <tr key={course.id || course.code || index}>
        <td><strong>{course.code || 'Not recorded'}</strong></td>
        <td>{course.name || 'Course name not recorded'}</td>
        <td>{course.creditHours ?? 'Not recorded'}</td>
        <td><StatusBadge tone="success">Approved Exit Exam</StatusBadge></td>
      </tr>)}</tbody>
    </table></div>
    <p>No taught-course hours or semester placement required.</p>
  </section>;
}
