import { Link, useLocation, useNavigate } from 'react-router-dom';
import StatusBadge from '../layout/StatusBadge';
import { formatDateTime } from '../../utils/presentation';

export default function AdvisingStudentTable({ students, basePath = '/advisor' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const state = { returnTo: location.pathname + location.search };
  return <div className="table-scroll portal-roster-scroll"><table className="student-directory-table portal-roster advisor-directory-roster">
    <caption className="sr-only">Advising students, assigned advisors and current workflow</caption>
    <thead><tr><th scope="col">Student name</th><th scope="col">Student ID</th><th scope="col">Assigned advisor</th><th scope="col">Current semester</th><th scope="col">Workflow status</th><th scope="col">Blocking step</th><th scope="col">Last updated</th></tr></thead>
    <tbody>{students.map(student => {
      const to = `${basePath}/advising-students/${student._id}`;
      return <tr key={student._id} className="student-profile-row" onClick={event => {
        if (event.target.closest('a') || window.getSelection()?.toString()) return;
        navigate(to, { state });
      }}>
        <td data-label="Student name"><Link to={to} state={state} aria-label={`View profile and actions for ${student.fullName}`}>{student.fullName}</Link></td>
        <td data-label="Student ID">{student.studentId || '—'}</td>
        <td data-label="Assigned advisor">{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
        <td data-label="Current semester">{student.currentSemester ?? '—'}</td>
        <td data-label="Workflow status"><StatusBadge>{student.workflowStatus || 'Not Started'}</StatusBadge></td>
        <td data-label="Blocking step">{student.blockingStep || 'None'}</td>
        <td data-label="Last updated">{student.updatedAt ? formatDateTime(student.updatedAt) : '—'}</td>
      </tr>;
    })}</tbody>
  </table></div>;
}
