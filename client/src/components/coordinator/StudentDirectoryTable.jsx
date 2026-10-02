import React from 'react';

export default function StudentDirectoryTable({ students, loading, onSelect }) {
  if (loading) {
    return <div className="resource-state">Loading students...</div>;
  }

  if (!students || students.length === 0) {
    return <div className="resource-state">No students match your filters.</div>;
  }

  const getStatusBadge = (status) => {
    return <span className="badge">{status}</span>;
  };

  const getStandingBadge = (standing) => {
    const isProbation = standing === 'Probation' || standing === 'Academic Probation';
    return <span className={`badge ${isProbation ? 'danger' : ''}`}>{standing}</span>;
  };

  const getAccountBadge = (isActive) => {
    return <span className={`badge ${!isActive ? 'danger' : ''}`}>{isActive ? 'Active' : 'Inactive'}</span>;
  };

  return (
    <div className="table-scroll">
      <table>
        <caption className="sr-only">Student Directory</caption>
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
              <td>{getStatusBadge(student.workflowStatus)}</td>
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
