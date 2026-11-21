import StatusBadge from '../layout/StatusBadge';

/* Req 9 — summary header of the student details page. */
export default function StudentDetailHeader({ student, canAssignAdvisor, onAssignAdvisor, children }) {
  const isAdvising = student.studentType === 'Advising Student';

  return (
    <header className="student-summary">
      <div className="student-identity-row">
        <div className="student-identity">
          <h1>{student.fullName}</h1>
          <p className="student-contact">{student.email} · ID {student.studentId || '—'}</p>
          <div className="student-statuses">
            <StatusBadge>{student.studentType}</StatusBadge>
            <StatusBadge>{student.workflowStatus}</StatusBadge>
            <StatusBadge>{student.accountStatus}</StatusBadge>
            <StatusBadge>{student.academicStanding}</StatusBadge>
          </div>
        </div>
        {isAdvising && (
          <div className="student-advisor">
            <span>Assigned advisor</span>
            {student.assignedAdvisor ? (
              <p>
                <strong>{student.assignedAdvisor.fullName}</strong>
                <span>{student.assignedAdvisor.email}</span>
              </p>
            ) : (
              <p>No advisor assigned</p>
            )}
          </div>
        )}
      </div>
      <nav className="student-profile-links" aria-label="Student records and actions">
          {children}
          {isAdvising && canAssignAdvisor && <button type="button" className="secondary" onClick={onAssignAdvisor}>{student.assignedAdvisor ? 'Reassign advisor' : 'Assign advisor'}</button>}
      </nav>
    </header>
  );
}
