import { Fragment, useState } from 'react';
import PortalState from '../layout/PortalState';
import { Link } from 'react-router-dom';

const workflowTones = {
  'Schedule Assigned': 'green',
  'Not Started': 'gray',
  'Swap Request Open': 'blue',
  'Swap Completed': 'green',
  'Swap Withdrawn': 'gray',
  'Swap Expired': 'red',
  Draft: 'yellow',
  'Ready for Student Review': 'blue',
  'Change Request Pending': 'yellow',
  'Pending Approval': 'yellow',
  'Awaiting Payment Choice': 'orange',
  'Deferred to Next Installment': 'purple',
  'Ready to Process': 'blue',
  Processed: 'green', Reopened: 'red',
  Normal: 'green',
  Advising: 'yellow',
};

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
}

function StatusBadge({ value, tone = 'gray' }) {
  return (
    <span className={`badge ${tone}`}>
      {value || '—'}
    </span>
  );
}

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
    <thead><tr><th>Student</th><th>Academic profile</th><th>Advisor</th><th>Workflow</th><th><span className="sr-only">Actions</span></th></tr></thead>
    <tbody>{students.map(student => <StudentRow key={student._id} student={student} basePath={basePath} showAcademicHistory={showAcademicHistory} />)}</tbody>
  </table></div>;
}

function StudentRow({ student, basePath, showAcademicHistory }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = `student-row-${student._id}`;
  return <Fragment>
    <tr>
      <td data-label="Student"><Link className="portal-record-link" to={`${basePath}/${student._id}`}>{student.fullName || "—"}</Link><span className="cell-subtitle">{student.studentId || "—"} · {student.studentType?.replace(" Student", "") || "—"}</span>{!student.isActive && <StatusBadge value="Inactive" tone="red" />}</td>
      <td data-label="Academic profile"><strong>{student.major || "Not set"} · Semester {student.currentSemester ?? "—"}</strong><span className="cell-subtitle">{student.academicStanding || "Standing unavailable"}</span></td>
      <td data-label="Advisor"><AdvisorCell advisor={student.assignedAdvisor}/></td>
      <td data-label="Workflow"><StatusBadge value={student.workflowStatus} tone={workflowTones[student.workflowStatus] || "gray"}/><span className="cell-subtitle">{student.blockingStep && student.blockingStep !== "None" ? student.blockingStep : "No blocking step"}</span><small className="portal-update">Updated {formatDate(student.lastUpdate || student.updatedAt)}</small></td>
      <td data-label="Actions"><button type="button" className="portal-text-action" aria-expanded={expanded} aria-controls={detailsId} aria-label={`${expanded ? "Hide" : "Show"} details for ${student.fullName}`} onClick={() => setExpanded(!expanded)}>{expanded ? "Less −" : "Details +"}</button></td>
    </tr>
    {expanded && <tr className="portal-roster-expanded"><td colSpan={5} id={detailsId}><dl className="portal-record-facts">
      <div><dt>Email</dt><dd>{student.email || "—"}</dd></div>
      <div><dt>Last update</dt><dd>{formatDate(student.lastUpdate || student.updatedAt)}</dd></div>
      <div><dt>Account status</dt><dd>{student.isActive ? "Active" : "Inactive"}</dd></div>
    </dl><div className="portal-record-actions"><Link to={`${basePath}/${student._id}`}>Open student record →</Link>{showAcademicHistory && <Link to={`${basePath}/${student._id}/history`}>Academic history →</Link>}</div></td></tr>}
  </Fragment>;
}
