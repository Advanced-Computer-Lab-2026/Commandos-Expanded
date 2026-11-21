import TableDetailRow from '../layout/TableDetailRow';
import { Link, useLocation } from 'react-router-dom';
import StatusBadge from '../layout/StatusBadge';
import { formatDate } from '../../utils/presentation';
export default function AdvisingStudentTable({ students, basePath = '/advisor' }) {
  const location = useLocation();
  const returnTo = location.pathname + location.search;
  return <div className="table-scroll"><table className="advising-roster-table">
    <caption className="sr-only">Advising roster</caption>
    <thead><tr><th scope="col">Student</th><th scope="col">Academic profile</th><th scope="col">Advisor</th><th scope="col">Workflow</th><th scope="col">Records</th></tr></thead>
    <tbody>{students.map(student => <TableDetailRow key={student._id}>
      <td>
        <Link data-row-detail-action to={`${basePath}/advising-students/${student._id}`} state={{ returnTo }} aria-label={`View profile for ${student.fullName}`}><strong>{student.fullName}</strong></Link>
        <small>{student.studentId}</small>
      </td>
      <td>{student.major}<small><StatusBadge>{student.academicStanding}</StatusBadge></small></td>
      <td>{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
      <td><StatusBadge>{student.workflowStatus}</StatusBadge><small>{student.blockingStep && student.blockingStep !== 'None' ? <StatusBadge tone="danger">Blocking Step: {student.blockingStep}</StatusBadge> : 'No blocking step'}</small><small>Updated {student.updatedAt ? formatDate(student.updatedAt) : '—'}</small></td>
      <td><details className="portal-row-options"><summary aria-label={`Academic records for ${student.fullName}`}>Records</summary><div><Link to={`${basePath}/students/${student._id}/history`}>Academic history</Link><Link to={`${basePath}/students/${student._id}/transcript`}>Transcript</Link></div></details></td>
    </TableDetailRow>)}</tbody>
  </table></div>;
}
