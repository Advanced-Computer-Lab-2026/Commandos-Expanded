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
  Processed: 'green',
  Reopened: 'red',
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
  onSelect,
  basePath = '/coordinator/students',
  showAcademicHistory = false,
}) {
  if (loading) {
    return (
      <div className="resource-state" role="status">
        <LoaderCircle size={24} aria-hidden="true" />
        <span className="sr-only">Loading students</span>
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
        <colgroup>
          <col style={{ width: '115px' }} /><col style={{ width: '170px' }} />
          <col style={{ width: '220px' }} /><col style={{ width: '125px' }} />
          <col style={{ width: '100px' }} /><col style={{ width: '125px' }} />
          <col style={{ width: '175px' }} /><col style={{ width: '170px' }} />
          <col style={{ width: '180px' }} /><col style={{ width: '165px' }} />
          <col style={{ width: '125px' }} /><col style={{ width: '90px' }} />
          <col style={{ width: '180px' }} />
        </colgroup>
        <thead>
          <tr>
            <th>Student ID</th>
            <th>Name</th>
            <th>Email</th>
            <th>Type</th>
            <th>Major</th>
            <th>Current Semester</th>
            <th>Standing</th>
            <th>Assigned Advisor</th>
            <th>Workflow Status</th>
            <th>Blocking Step</th>
            <th>Last Update</th>
            <th>Account</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {students.map((student, index) => {
            const standingTone = !student.academicStanding
              ? 'gray'
              : student.academicStanding.toLowerCase().includes('probation') ? 'gray' : 'green';
            const accountTone = student.isActive ? 'green' : 'red';

            return (
              <tr
                key={student._id}
                style={{ backgroundColor: index % 2 ? '#fbfcff' : 'white' }}
                onMouseEnter={event => { event.currentTarget.style.backgroundColor = '#f6f8fc'; }}
                onMouseLeave={event => { event.currentTarget.style.backgroundColor = index % 2 ? '#fbfcff' : 'white'; }}
              >
                <td><strong>{student.studentId || '—'}</strong></td>
                <td>{student.fullName || '—'}</td>
                <td>{student.email || '—'}</td>
                <td>{student.studentType ? student.studentType.replace(' Student', '') : '—'}</td>
                <td>{student.major || 'Not set'}</td>
                <td>{student.currentSemester ?? '—'}</td>
                <td>
                  <StatusBadge
                    value={!student.academicStanding ? '—' : student.academicStanding.toLowerCase().includes('probation') ? 'Probation' : 'Good'}
                    tone={standingTone}
                  />
                </td>
                <td><AdvisorCell advisor={student.assignedAdvisor} /></td>
                <td>
                  <StatusBadge
                    value={student.workflowStatus}
                    tone={workflowTones[student.workflowStatus] || 'gray'}
                  />
                </td>
                <td>{student.blockingStep === 'None' || !student.blockingStep ? 'None' : student.blockingStep}</td>
                <td>{formatDate(student.lastUpdate || student.updatedAt)}</td>
                <td>
                  <StatusBadge
                    value={student.isActive ? 'Active' : 'Inactive'}
                    tone={accountTone}
                  />
                </td>
                <td>
                  <div className="student-directory-actions">
                    <button type="button" className="text-button" onClick={() => onSelect?.(student)}>Quick view</button>
                    <Link className="text-button" to={`${basePath}/${student._id}`}>View profile</Link>
                    {showAcademicHistory && (student.studentType || student.role) === 'Advising Student' && <Link className="text-button" to={`${basePath}/${student._id}/history`}>Academic history</Link>}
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
