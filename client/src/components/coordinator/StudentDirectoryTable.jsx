import React from 'react';

export default function StudentDirectoryTable({ students, onSelect }) {
  return (
    <div className="table-scroll">
      <table>
        <caption className="sr-only">Student directory and academic status</caption>
        <thead>
          <tr>
            <th>ID</th>
            <th>Name</th>
            <th>Email</th>
            <th>Type</th>
            <th>Major</th>
            <th>Sem.</th>
            <th>Standing</th>
            <th>Advisor</th>
            <th>Workflow</th>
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
              <td>
                <strong>{student.fullName}</strong>
              </td>
              <td>
                <span className="cell-subtitle">{student.email}</span>
              </td>
              <td>
                <span className="badge">{student.studentType}</span>
              </td>
              <td>{student.major}</td>
              <td>{student.currentSemester}</td>
              <td>
                <span className="badge">{student.academicStanding}</span>
              </td>
              <td>
                <span className="cell-subtitle">{student.assignedAdvisor?.fullName || 'Unassigned'}</span>
              </td>
              <td>
                <span className="badge">{student.workflowStatus}</span>
              </td>
              <td>
                <span className="cell-subtitle">{student.blockingStep || 'None'}</span>
              </td>
              <td>
                <span className="cell-subtitle">{student.updatedAt ? new Date(student.updatedAt).toLocaleDateString() : 'N/A'}</span>
              </td>
              <td>
                <span className={`badge ${student.isActive ? '' : 'danger'}`}>
                  {student.isActive ? 'Active' : 'Inactive'}
                </span>
              </td>
              <td>
                <button
                  className="text-button"
                  onClick={() => onSelect(student._id)}
                >
                  View
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
