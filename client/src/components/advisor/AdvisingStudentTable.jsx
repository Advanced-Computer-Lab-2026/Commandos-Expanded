import { Link } from 'react-router-dom';
import StatusBadge from '../layout/StatusBadge';
import ActionMenu from '../layout/ActionMenu';
import { formatDate } from '../../utils/presentation';
export default function AdvisingStudentTable({ students, basePath = '/advisor' }) {
  return <div className="table-scroll"><table className="advising-roster-table">
    <caption className="sr-only">Advising roster</caption>
    <thead><tr><th scope="col">Student</th><th scope="col">Academic profile</th><th scope="col">Advisor</th><th scope="col">Workflow</th><th scope="col">Records</th></tr></thead>
    <tbody>{students.map(student => <tr key={student._id}>
      <td><Link className="portal-record-link" to={`${basePath}/advising-students/${student._id}`}>{student.fullName}</Link><small>{student.studentId}</small></td>
      <td>{student.major}<small>{student.academicStanding}</small></td>
      <td>{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
      <td><StatusBadge>{student.workflowStatus}</StatusBadge><small>{student.blockingStep || 'No blocking step'}</small><small>Updated {student.updatedAt ? formatDate(student.updatedAt) : '—'}</small></td>
      <td><ActionMenu label="Records" accessibleLabel={`Academic records for ${student.fullName}`}><Link to={`${basePath}/students/${student._id}/history`}>Academic history</Link><Link to={`${basePath}/students/${student._id}/transcript`}>Transcript</Link></ActionMenu></td>
    </tr>)}</tbody>
  </table></div>;
}
