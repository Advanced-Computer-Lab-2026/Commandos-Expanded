import TableDetailRow from '../layout/TableDetailRow';
import { formatDate } from '../../utils/presentation';
import StatusBadge from '../layout/StatusBadge';
import PortalState from '../layout/PortalState';
import { Link, useLocation } from 'react-router-dom';

function AdvisorCell({ advisor }) {
  if (!advisor) return 'Unassigned';

  if (typeof advisor === 'string') {
    return advisor;
  }

  const name = advisor.fullName || advisor.name || 'Advisor';
  return name;
}

export default function StudentDirectoryTable({
  students = [],
  loading,
  error,
  onRetry,
  basePath = '/coordinator/students',
  showAcademicHistory = false,
}) {
  if (loading) return <PortalState tone="loading" title="Loading students" description="Retrieving the student directory." />;
  if (error) return <PortalState tone="error" title="Student directory couldn’t be loaded" description={typeof error === "string" ? error : error.message || "Please try again."} actionLabel="Try again" onAction={onRetry} />;
  if (!students.length) return <PortalState tone="filtered" title="No matching students" description="Try another name, email or student ID, or adjust the student filters." />;

  return <div className="table-scroll portal-roster-scroll"><table className="student-directory-table portal-roster">
    <caption className="sr-only">Student directory roster</caption>
    <thead><tr><th>Student</th><th>Academic profile</th><th>Advisor</th><th>Workflow</th><th>Updated</th><th><span className="sr-only">Actions</span></th></tr></thead>
    <tbody>{students.map(student => <StudentRow key={student._id} student={student} basePath={basePath} showAcademicHistory={showAcademicHistory} />)}</tbody>
  </table></div>;
}

function StudentRow({ student, basePath, showAcademicHistory }) {
  const location = useLocation();
  const returnState = { returnTo: location.pathname + location.search };
  return <TableDetailRow>
      <td data-label="Student">
        <Link data-row-detail-action state={returnState} to={`${basePath}/${student._id}`} aria-label={`View profile for ${student.fullName || 'student'}`}><strong>{student.fullName || "—"}</strong></Link>
        <span className="cell-subtitle">{student.studentId || "—"} · {student.studentType?.replace(" Student", "") || "—"}</span>
        {!student.isActive && <StatusBadge>Inactive</StatusBadge>}
      </td>
      <td data-label="Academic profile">
        <strong>{student.major || "Not set"} · Semester {student.currentSemester ?? "—"}</strong>
        <span className="cell-subtitle"><StatusBadge>{student.academicStanding || "Standing unavailable"}</StatusBadge></span>
      </td>
      <td data-label="Advisor"><AdvisorCell advisor={student.assignedAdvisor}/></td>
      <td data-label="Workflow" title={!student.blockingStep || student.blockingStep === 'None' ? 'No blocking step' : undefined}><StatusBadge>{student.workflowStatus || "—"}</StatusBadge>{student.blockingStep && student.blockingStep !== "None" && <span className="cell-subtitle"><StatusBadge tone="danger">Blocking Step: {student.blockingStep}</StatusBadge></span>}</td>
      <td data-label="Updated" className="roster-updated">{formatDate(student.lastUpdate || student.updatedAt)}</td>
      <td data-label="Actions">{showAcademicHistory && <Link className="roster-record-link" aria-label={`Academic history for ${student.fullName || 'student'}`} to={`${basePath}/${student._id}/history`}>History</Link>}</td>
    </TableDetailRow>;
}
