import { LoaderCircle, UsersRound } from 'lucide-react';

const badgeTones = {
  green: { background: '#e9f6f0', color: '#327f62' },
  gray: { background: '#f1f3f6', color: '#687385' },
  blue: { background: '#eaf2ff', color: '#3564a7' },
  red: { background: '#fff0f1', color: '#a93042' },
  yellow: { background: '#fff8e6', color: '#9a6a13' },
  orange: { background: '#fff1e6', color: '#a65a1d' },
  purple: { background: '#f3edfc', color: '#8063a4' },
};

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

function StatusBadge({ value, tone }) {
  return (
    <span
      className="badge"
      style={{
        ...(badgeTones[tone] || badgeTones.gray),
        borderRadius: '999px',
        whiteSpace: 'nowrap',
      }}
    >
      {value || '—'}
    </span>
  );
}

function AdvisorCell({ advisor }) {
  if (!advisor) return 'Unassigned';

  if (typeof advisor === 'string') {
    return advisor;
  }

  return (
    <>
      {advisor.fullName || advisor.name || 'Advisor'}
      {advisor.email && <span className="cell-subtitle">{advisor.email}</span>}
    </>
  );
}

export default function StudentDirectoryTable({
  students = [],
  loading,
  error,
  onSelect,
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
        {message}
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
      <table style={{ color: '#000' }}>
        <caption className="sr-only">Student directory roster</caption>
        <thead>
          <tr>
            <th>Student ID</th>
            <th>Name</th>
            <th>Email</th>
            <th>Type</th>
            <th>Major</th>
            <th>Sem</th>
            <th>Standing</th>
            <th>Advisor</th>
            <th>Workflow Status</th>
            <th>Blocking Step</th>
            <th>Last Update</th>
            <th>Account</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {students.map(student => {
            const standingTone = student.academicStanding?.toLowerCase().includes('probation')
              ? 'yellow'
              : 'green';
            const accountTone = student.isActive ? 'green' : 'red';

            return (
              <tr key={student._id}>
                <td><strong>{student.studentId || '—'}</strong></td>
                <td>{student.fullName || '—'}</td>
                <td>{student.email || '—'}</td>
                <td>{student.studentType || '—'}</td>
                <td>{student.major || '—'}</td>
                <td>{student.currentSemester ?? '—'}</td>
                <td>
                  <StatusBadge value={student.academicStanding} tone={standingTone} />
                </td>
                <td><AdvisorCell advisor={student.assignedAdvisor} /></td>
                <td>
                  <StatusBadge
                    value={student.workflowStatus}
                    tone={workflowTones[student.workflowStatus] || 'gray'}
                  />
                </td>
                <td>{student.blockingStep || '—'}</td>
                <td>{formatDate(student.lastUpdate)}</td>
                <td>
                  <StatusBadge
                    value={student.isActive ? 'Active' : 'Inactive'}
                    tone={accountTone}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => onSelect?.(student)}
                  >
                    View
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
