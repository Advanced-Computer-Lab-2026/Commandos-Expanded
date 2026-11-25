import { formatDate, formatDateTime } from '../../utils/presentation';
import StatusBadge from '../layout/StatusBadge';
import { Fragment, useState } from 'react';
import PortalState from '../layout/PortalState';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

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
  compact = false,
  coordinatorColumns = false,
  showWorkflowDetails = false,
}) {
  if (loading) return <PortalState tone="loading" title="Loading students" description="Retrieving the student directory." />;
  if (error) return <PortalState tone="error" title="Student directory couldn’t be loaded" description={typeof error === "string" ? error : error.message || "Please try again."} actionLabel="Try again" onAction={onRetry} />;
  if (!students.length) return <PortalState tone="filtered" title="No matching students" description="Try another name, email or student ID, or adjust the student filters." />;

  return <div className="table-scroll portal-roster-scroll"><table className={`student-directory-table portal-roster${coordinatorColumns ? ' coordinator-student-summary-table' : ''}${showWorkflowDetails ? ' student-directory-workflow-table' : ''}`}>
    <caption className="sr-only">Student directory roster</caption>
    <thead>{coordinatorColumns ? <tr><th>Student name</th><th>Student ID</th><th>Student type</th><th>Major</th><th>Semester</th><th>Assigned advisor</th></tr> : compact && showWorkflowDetails ? <tr><th>Student name / GUC email</th><th>Student ID</th><th>Student type</th><th>Major / current semester</th><th>Assigned advisor</th><th>Workflow status</th><th>Blocking step</th><th>Last updated</th></tr> : compact ? <tr><th>Student name</th><th>Student ID</th><th>Assigned advisor</th><th>Current semester</th></tr> : <tr><th>Student</th><th>Academic profile</th><th>Advisor</th><th>Workflow</th><th><span className="sr-only">Actions</span></th></tr>}</thead>
    <tbody>{students.map(student => compact ? <CompactStudentRow key={student._id} student={student} basePath={basePath} coordinatorColumns={coordinatorColumns} showWorkflowDetails={showWorkflowDetails} /> : <StudentRow key={student._id} student={student} basePath={basePath} showAcademicHistory={showAcademicHistory} />)}</tbody>
  </table></div>;
}

function CompactStudentRow({ student, basePath, showWorkflowDetails, coordinatorColumns }) {
  const location = useLocation();
  const navigate = useNavigate();
  const to = `${basePath}/${student._id}`;
  const state = { returnTo: location.pathname + location.search };
  return <tr className="student-profile-row" onClick={event => {
    if (event.target.closest('a')) return;
    if (!window.getSelection()?.toString()) navigate(to, { state });
  }}>
    <td data-label="Student name"><Link to={to} state={state} aria-label={`View profile and actions for ${student.fullName || 'student'}`}>{student.fullName || '—'}</Link>{showWorkflowDetails && <span className="cell-subtitle">{student.email || '—'}</span>}</td>
    <td data-label="Student ID">{student.studentId || '—'}</td>
    {showWorkflowDetails && <>
      <td data-label="Student type">{student.studentType || student.role || '—'}</td>
      <td data-label="Major / current semester">{student.major || 'Undeclared'}<span className="cell-subtitle">Semester {student.currentSemester ?? '—'}</span></td>
    </>}
    {coordinatorColumns && <><td data-label="Student type">{student.studentType || student.role || 'Not recorded'}</td><td data-label="Major">{student.major || 'Undeclared'}</td><td data-label="Semester">{student.currentSemester ?? '—'}</td></>}
    <td data-label="Assigned advisor"><AdvisorCell advisor={student.assignedAdvisor} /></td>
    {showWorkflowDetails ? <>
      <td data-label="Workflow status"><StatusBadge>{student.workflowStatus || 'Not assigned'}</StatusBadge></td>
      <td data-label="Blocking step">{student.blockingStep || 'None'}</td>
      <td data-label="Last updated">{student.lastUpdate || student.updatedAt ? formatDateTime(student.lastUpdate || student.updatedAt) : 'Not recorded'}</td>
    </> : !coordinatorColumns && <td data-label="Current semester">{student.currentSemester ?? '—'}</td>}
  </tr>;
}

function StudentRow({ student, basePath, showAcademicHistory }) {
  const location = useLocation();
  const returnState = { returnTo: location.pathname + location.search };
  const [expanded, setExpanded] = useState(false);
  const detailsId = `student-row-${student._id}`;
  return <Fragment>
    <tr>
      <td data-label="Student">
        <strong>{student.fullName || "—"}</strong>
        <span className="cell-subtitle">{student.studentId || "—"} · {student.studentType?.replace(" Student", "") || "—"}</span>
        <Link className="student-profile-action" state={returnState} to={`${basePath}/${student._id}`} aria-label={`View profile and actions for ${student.fullName || 'student'}`}>View profile &amp; actions</Link>
        {!student.isActive && <StatusBadge>Inactive</StatusBadge>}
      </td>
      <td data-label="Academic profile">
        <strong>{student.major || "Not set"} · Semester {student.currentSemester ?? "—"}</strong>
        <span className="cell-subtitle"><StatusBadge>{student.academicStanding || "Standing unavailable"}</StatusBadge></span>
      </td>
      <td data-label="Advisor"><AdvisorCell advisor={student.assignedAdvisor}/></td>
      <td data-label="Workflow"><StatusBadge>{student.workflowStatus || "—"}</StatusBadge><span className="cell-subtitle">{student.blockingStep && student.blockingStep !== "None" ? student.blockingStep : "No blocking step"}</span><small className="portal-update">Updated {formatDate(student.lastUpdate || student.updatedAt)}</small></td>
      <td data-label="Actions"><button type="button" className="roster-details-button" aria-expanded={expanded} aria-controls={detailsId} aria-label={`${expanded ? "Hide" : "Show"} details for ${student.fullName}`} onClick={() => setExpanded(!expanded)}>{expanded ? "Less" : "Details"}</button></td>
    </tr>
    {expanded && <tr className="portal-roster-expanded"><td colSpan={5} id={detailsId}><dl className="portal-record-facts">
      <div><dt>Email</dt><dd>{student.email || "—"}</dd></div>
      <div><dt>Last update</dt><dd>{formatDate(student.lastUpdate || student.updatedAt)}</dd></div>
      <div><dt>Account status</dt><dd>{student.isActive ? "Active" : "Inactive"}</dd></div>
    </dl>{showAcademicHistory && <div className="portal-record-actions"><Link className="roster-record-link" to={`${basePath}/${student._id}/history`}>Academic history<ArrowRight size={14} aria-hidden="true" /></Link></div>}</td></tr>}
  </Fragment>;
}
