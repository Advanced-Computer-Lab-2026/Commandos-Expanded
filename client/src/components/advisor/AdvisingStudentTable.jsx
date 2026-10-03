import React from 'react';

export default function AdvisingStudentTable({ students, onStudentClick }) {
  return (
    <div className="table-scroll">
      <table>
        <caption className="sr-only">Advising Roster</caption>
        <thead>
          <tr>
            <th>Student</th>
            <th>ID</th>
            <th>Major</th>
            <th>Standing</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {students.map((student) => (
            <tr key={student._id}>
              <td>
                <button className="text-button" onClick={() => onStudentClick(student._id)}>
                  {student.fullName}
                </button>
              </td>
              <td>{student.studentId}</td>
              <td>{student.major}</td>
              <td>
                <span className={`badge ${student.academicStanding === 'Probation' ? 'danger' : 'success'}`}>
                  {student.academicStanding}
                </span>
              </td>
              <td>
                <span className="cell-subtitle">{student.workflowStatus}</span>
              </td>
              <td>
                <button className="icon-button" onClick={() => onStudentClick(student._id)}>
                  View Profile
                </button>
              </td>
            </tr>
          ))}
          {students.length === 0 && (
            <tr>
              <td colSpan="6" style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>
                No students found matching the criteria.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
