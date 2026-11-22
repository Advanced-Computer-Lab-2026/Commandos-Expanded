import { formatDate } from '../../utils/presentation';
import StatusBadge from '../layout/StatusBadge';
import PortalState from '../layout/PortalState';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { openTableRow } from '../../utils/tableRowAction';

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
}) {
  if (loading) return <PortalState tone="loading" title="Loading students" description="Retrieving the student directory." />;
  if (error) return <PortalState tone="error" title="Student directory couldn’t be loaded" description={typeof error === "string" ? error : error.message || "Please try again."} actionLabel="Try again" onAction={onRetry} />;
  if (!students.length) return <PortalState tone="filtered" title="No matching students" description="Try another name, email or student ID, or adjust the student filters." />;

  return <div className="table-scroll portal-roster-scroll"><table className="student-directory-table portal-roster">
    <caption className="sr-only">Student directory roster</caption>
    <thead><tr><th>Student</th><th>Academic profile</th><th>Advisor</th><th>Workflow</th></tr></thead>
    <tbody>{students.map(student => <StudentRow key={student._id} student={student} basePath={basePath} />)}</tbody>
  </table></div>;
}

function StudentRow({ student, basePath }) {
  const location = useLocation();
  const navigate = useNavigate();
  const returnState = { returnTo: location.pathname + location.search };
  return (
    <tr className="table-row-openable" onClick={event => openTableRow(event, () => navigate(`${basePath}/${student._id}`, { state: returnState }))}>
      <td data-label="Student">
        <strong><Link className="table-primary-link" state={returnState} to={`${basePath}/${student._id}`} aria-label={`View summary for ${student.fullName || 'student'}`}>{student.fullName || "—"}</Link></strong>
        <span className="cell-subtitle">{student.studentId || "—"} · {student.studentType?.replace(" Student", "") || "—"}</span>
        {!student.isActive && <StatusBadge>Inactive</StatusBadge>}
      </td>
      <td data-label="Academic profile">
        <strong>{student.major || "Not set"} · Semester {student.currentSemester ?? "—"}</strong>
        <span className="cell-subtitle"><StatusBadge>{student.academicStanding || "Standing unavailable"}</StatusBadge></span>
      </td>
      <td data-label="Advisor"><AdvisorCell advisor={student.assignedAdvisor}/></td>
      <td data-label="Workflow"><StatusBadge>{student.workflowStatus || "—"}</StatusBadge><span className="cell-subtitle">{student.blockingStep && student.blockingStep !== "None" ? student.blockingStep : "No blocking step"}</span><small className="portal-update">Updated {formatDate(student.lastUpdate || student.updatedAt)}</small></td>
    </tr>
  );
}
