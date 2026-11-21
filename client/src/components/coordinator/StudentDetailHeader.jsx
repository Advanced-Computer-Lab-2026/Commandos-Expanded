import StatusBadge from '../layout/StatusBadge';
import './StudentDetailHeader.css';

/* Req 9 — summary header of the student details page. */
export default function StudentDetailHeader({ student, canAssignAdvisor, onAssignAdvisor, showAccountStatus = true, children }) {
  const isAdvising = student.studentType === 'Advising Student';

  return (
    <header className="data-card student-summary" style={{ padding:24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <p className="eyebrow">STUDENT DETAILS</p><h1>{student.fullName}</h1>
          <p className="student-record-contact">{student.email} · ID {student.studentId || '—'}</p>
          <div className="student-record-context">
            <span>Student type: <strong>{student.studentType || 'Not recorded'}</strong></span>
            <span>Schedule: <strong>{student.workflowStatus || 'Not recorded'}</strong></span>
            {showAccountStatus && <span>Account: <strong>{student.accountStatus || 'Not recorded'}</strong></span>}
          </div>
          <div className="student-record-primary-status"><StatusBadge>Academic standing: {student.academicStanding || 'Not recorded'}</StatusBadge></div>
        </div>
        {isAdvising && (
          <div style={{ minWidth: 220 }}>
            <small>Assigned advisor</small>
            {student.assignedAdvisor ? (
              <p style={{ margin: '2px 0 8px', color: 'var(--text-h)' }}>
                {student.assignedAdvisor.fullName}
                <br />
                <small>{student.assignedAdvisor.email}</small>
              </p>
            ) : (
              <p style={{ margin: '2px 0 8px' }}>No advisor assigned</p>
            )}
          </div>
        )}
      </div>
      <section className="student-suggested-actions" aria-label="Suggested actions">
        <h2>Suggested actions</h2>
        <div className="student-action-grid">
          {children}
          {isAdvising && canAssignAdvisor && <button type="button" className="secondary" onClick={onAssignAdvisor}>{student.assignedAdvisor ? 'Reassign advisor' : 'Assign advisor'}</button>}
        </div>
      </section>
    </header>
  );
}
