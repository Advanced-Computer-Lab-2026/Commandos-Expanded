import { unresolvedRejectedExitExams } from '../../utils/graduationPlanEligibility';
import './unresolvedPlanExitExams.css';

export default function UnresolvedPlanExitExams({ context, termsPlan }) {
  const courses = unresolvedRejectedExitExams(context, termsPlan);
  if (!courses.length) return null;
  return <section className="unresolved-plan-exams" aria-label="Unresolved rejected exit-exam courses">
    <h3>Unresolved rejected exit-exam courses</h3>
    <p>Place these courses in valid taught-course terms before submitting. You can still save an unfinished private draft.</p>
    <div className="table-scroll"><table>
      <caption className="sr-only">Rejected exit-exam courses that still need valid term placements</caption>
      <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Why unresolved</th><th scope="col">Coordinator response</th></tr></thead>
      <tbody>{courses.map(course => <tr key={course.id}>
        <td data-label="Course"><strong>{course.code}</strong><span className="cell-subtitle">{course.name}</span><span className="unresolved-plan-exam-status">Unresolved · Exit exam rejected</span></td>
        <td data-label="Credit hours">{course.creditHours}</td>
        <td data-label="Why unresolved">{course.placementReason}</td>
        <td data-label="Coordinator response">{course.exitExamRejectionNote || 'No response note recorded.'}</td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}
