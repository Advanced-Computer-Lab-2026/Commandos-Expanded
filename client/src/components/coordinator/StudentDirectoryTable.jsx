import React from 'react';

export default function StudentDirectoryTable({ students, loading, error, onSelect, onClearFilters }) {
  if (loading) {
    return (
      <div className="resource-state">
        <div className="spinner"></div>
        <p>Loading student roster...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="resource-state error">
        <div className="error-banner" style={{ color: '#bd3341', marginBottom: '12px', fontWeight: '600' }}>
          API Error: {error.message || 'Failed to load students'}
        </div>
        <button className="secondary" onClick={() => window.location.reload()}>Retry</button>
      </div>
    );
  }

  if (!Array.isArray(students) || students.length === 0) {
    return (
      <div className="resource-state empty">
        <div style={{ fontSize: '40px', marginBottom: '12px' }}>🎓</div>
        <p>No students match your filters.</p>
        <button className="secondary" onClick={onClearFilters}>Clear all filters</button>
      </div>
    );
  }

  const getWorkflowBadge = (status) => {
    const colors = {
      'Processed': 'success',
      'Swap Completed': 'success',
      'Ready for Student Review': 'info',
      'Ready to Process': 'info',
      'Swap Request Open': 'info',
      'Change Request Pending': 'warning',
      'Pending Approval': 'warning',
      'Draft': 'warning',
      'Awaiting Payment Choice': 'orange',
      'Deferred to Next Installment': 'purple',
      'Swap Expired': 'danger',
      'Reopened': 'danger',
      'Not Started': 'gray',
      'Swap Withdrawn': 'gray'
    };
    const colorClass = colors[status] || '';
    return <span className={`badge ${colorClass}`}>{status}</span>;
  };

  const getStandingBadge = (standing) => {
    const isProbation = standing?.toLowerCase().includes('probation');
    return <span className={`badge ${isProbation ? 'warning' : 'success'}`}>{standing}</span>;
  };

  const getAccountBadge = (isActive) => {
    return <span className={`badge ${isActive ? 'success' : 'danger'}`}>{isActive ? 'Active' : 'Inactive'}</span>;
  };

  return (
    <div className="table-scroll">
      <table>
        <caption className="sr-only">Student Directory Roster</caption>
        <thead>
          <tr>
            <th>Student ID</th>
            <th>Full Name</th>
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
          {students.map(student => (
            <tr key={student._id}>
              <td><strong>{student.studentId}</strong></td>
              <td>{student.fullName}</td>
              <td>{student.email}</td>
              <td>{student.studentType}</td>
              <td>{student.major}</td>
              <td>{student.currentSemester}</td>
              <td>{getStandingBadge(student.academicStanding)}</td>
              <td>{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
              <td>{getWorkflowBadge(student.workflowStatus)}</td>
              <td>{student.blockingStep || '—'}</td>
              <td>{student.lastUpdate ? new Date(student.lastUpdate).toLocaleDateString() : 'N/A'}</td>
              <td>{getAccountBadge(student.isActive)}</td>
              <td>
                <button className="text-button" onClick={() => onSelect(student)}>View</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
