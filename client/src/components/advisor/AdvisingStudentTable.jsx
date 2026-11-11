export default function AdvisingStudentTable({ students, onStudentClick }) {
  return <div className="table-scroll"><table className="advising-roster-table">
    <caption className="sr-only">Advising roster</caption>
    <thead><tr><th scope="col">Student</th><th scope="col">Academic profile</th><th scope="col">Advisor</th><th scope="col">Workflow</th><th scope="col">Records</th></tr></thead>
    <tbody>{students.map(student => <tr key={student._id}>
      <td><button className="text-button advising-student-name" onClick={() => onStudentClick(student._id)}>{student.fullName}</button><small>{student.studentId}</small></td>
      <td>{student.major}<small>{student.academicStanding}</small></td>
      <td>{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
      <td><strong>{student.workflowStatus}</strong><small>{student.blockingStep || 'No blocking step'}</small><small>Updated {student.updatedAt ? new Date(student.updatedAt).toLocaleDateString() : '—'}</small></td>
      <td><details className="portal-row-options"><summary aria-label={`Academic records for ${student.fullName}`}>Records</summary><div><button type="button" className="text-button" onClick={() => onStudentClick('history', student._id)}>Academic history</button><button type="button" className="text-button" onClick={() => onStudentClick('transcript', student._id)}>Transcript / PDF</button></div></details></td>
    </tr>)}</tbody>
  </table></div>;
}
