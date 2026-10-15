import { LoaderCircle, UsersRound } from 'lucide-react';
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
  if (loading) {
    return (
      <div className="resource-state" role="status">
        <LoaderCircle size={24} aria-hidden="true" />
        <p>Loading students…</p>
      </div>
    );
  }

  if (error) {
    const message = typeof error === 'string'
      ? error
      : error.message || 'Failed to load students.';

    return (
      <div
        className="resource-state"
        role="alert"
        style={{
          margin: '20px',
          padding: '16px',
          textAlign: 'left',
          color: '#a93042',
          background: '#fff0f1',
          border: '1px solid #f5d3da',
          borderRadius: '6px',
        }}
      >
        {message} {onRetry && <button type="button" className="text-button" onClick={onRetry}>Retry</button>}
      </div>
    );
  }

  if (students.length === 0) {
    return (
      <div className="resource-state">
        <UsersRound size={28} aria-hidden="true" />
        <h3>No students match your filters.</h3>
      </div>
    );
  }

  return (
    <div className="table-scroll">
      <table className="student-directory-table">
        <caption className="sr-only">Student directory roster</caption>
        <thead>
          <tr>
            <th scope="col">Student</th>
            <th scope="col">Academic details</th>
            <th scope="col">Assigned advisor</th>
            <th scope="col">Workflow</th>
            <th scope="col">Account / activity</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {students.map((student) => {
            const standingTone = !student.academicStanding
              ? 'gray'
              : student.academicStanding.toLowerCase().includes('probation') ? 'gray' : 'green';
            const accountTone = student.isActive ? 'green' : 'red';

            return (
              <tr key={student._id}>
                <td data-label="Student">
                  <strong>{student.fullName || '—'}</strong>
                  <span className="cell-subtitle">ID: {student.studentId || '—'}</span>
                  <span className="cell-subtitle">{student.email || '—'}</span>
                </td>
                <td data-label="Academic details">
                  <strong>{student.major || 'Not set'} · Semester {student.currentSemester ?? '—'}</strong>
                  <span className="cell-subtitle">{student.studentType ? student.studentType.replace(' Student', '') : '—'}</span>
                  <StatusBadge
                    value={!student.academicStanding ? '—' : student.academicStanding.toLowerCase().includes('probation') ? 'Probation' : 'Good'}
                    tone={standingTone}
                  />
                </td>
                <td data-label="Assigned advisor"><AdvisorCell advisor={student.assignedAdvisor} /></td>
                <td data-label="Workflow">
                  <StatusBadge
                    value={student.workflowStatus}
                    tone={workflowTones[student.workflowStatus] || 'gray'}
                  />
                  <span className="cell-subtitle">Blocking: {student.blockingStep === 'None' || !student.blockingStep ? 'None' : student.blockingStep}</span>
                </td>
                <td data-label="Account / activity">
                  <StatusBadge
                    value={student.isActive ? 'Active' : 'Inactive'}
                    tone={accountTone}
                  />
                  <span className="cell-subtitle">Updated: {formatDate(student.lastUpdate || student.updatedAt)}</span>
                </td>
                <td data-label="Actions">
                  <div className="student-directory-actions">
                    <Link className="text-button" to={`${basePath}/${student._id}`}>View profile</Link>
                    {showAcademicHistory && <Link className="text-button" to={`${basePath}/${student._id}/history`}>Academic History</Link>}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
