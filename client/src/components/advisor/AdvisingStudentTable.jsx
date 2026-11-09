
export default function AdvisingStudentTable({ students, onStudentClick }) {
  return (
    <div className="table-scroll">
      <table>
        <caption className="sr-only">Advising Roster</caption>
        <thead>
          <tr>
            <th>Student</th>
            <th>ID</th>
            <th>Advisor</th>
            <th>Major</th>
            <th>Standing</th>
            <th>Status</th>
            <th>Blocking Step</th>
            <th>Last Update</th>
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
              <td>{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
              <td>{student.major}</td>
              <td>
                <span className={`badge ${student.academicStanding === 'Probation' ? 'danger' : 'success'}`}>
                  {student.academicStanding}
                </span>
              </td>
              <td>
                <span className="cell-subtitle">{student.workflowStatus}</span>
              </td>
              <td>{student.blockingStep || 'None'}</td>
              <td>{student.updatedAt ? new Date(student.updatedAt).toLocaleDateString() : '—'}</td>
              <td>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="text-button" onClick={() => onStudentClick(student._id)}>
                    Open details
                  </button>
                  <button
                    className="text-button"
                    onClick={() => onStudentClick('history', student._id)}
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Academic history
                  </button>
                  <button className="text-button" onClick={() => onStudentClick('transcript', student._id)}>Transcript / PDF</button>
                </div>
              </td>
            </tr>
          ))}
          {students.length === 0 && (
            <tr>
              <td colSpan="9" style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>
                No students found matching the criteria.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}