import { Link, useLocation, useNavigate } from 'react-router-dom';
import StatusBadge from '../layout/StatusBadge';
import { formatDate } from '../../utils/presentation';
import { openTableRow } from '../../utils/tableRowAction';
export default function AdvisingStudentTable({ students, basePath = '/advisor' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = location.pathname + location.search;
  return <div className="table-scroll"><table className="advising-roster-table">
    <caption className="sr-only">Advising roster</caption>
    <thead><tr><th scope="col">Student</th><th scope="col">Academic profile</th><th scope="col">Advisor</th><th scope="col">Workflow</th><th scope="col">Records</th></tr></thead>
    <tbody>{students.map(student => <tr key={student._id} className="table-row-openable" onClick={event => openTableRow(event, () => navigate(`${basePath}/advising-students/${student._id}`, { state: { returnTo } }))}>
      <td>
        <strong><Link className="table-primary-link" to={`${basePath}/advising-students/${student._id}`} state={{ returnTo }} aria-label={`View profile and actions for ${student.fullName}`}>{student.fullName}</Link></strong>
        <small>{student.studentId}</small>
      </td>
      <td>{student.major}<small>{student.academicStanding}</small></td>
      <td>{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
      <td><StatusBadge>{student.workflowStatus}</StatusBadge><small>{student.blockingStep || 'No blocking step'}</small><small>Updated {student.updatedAt ? formatDate(student.updatedAt) : '—'}</small></td>
      <td><details className="portal-row-options"><summary aria-label={`Academic records for ${student.fullName}`}>Records</summary><div><Link to={`${basePath}/students/${student._id}/history`}>Academic history</Link><Link to={`${basePath}/students/${student._id}/transcript`}>Transcript</Link></div></details></td>
    </tr>)}</tbody>
  </table></div>;
}
