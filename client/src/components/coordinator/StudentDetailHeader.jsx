import StatusBadge from '../layout/StatusBadge';
const badge = {
  display: 'inline-block',
  padding: '2px 10px',
  borderRadius: 5,
  fontSize: 10,
  border: '1px solid var(--accent-border)',
  background: 'var(--accent-bg)',
  color: 'var(--text-h)',
};

/* Req 9 — summary header of the student details page. */
export default function StudentDetailHeader({ student, canAssignAdvisor, onAssignAdvisor, children }) {
  const isAdvising = student.studentType === 'Advising Student';

  return (
    <header className="data-card student-summary" style={{ padding:24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <p className="eyebrow">STUDENT DETAILS</p><h1>{student.fullName}</h1>
          <p style={{ margin: '4px 0 12px' }}>{student.email} · ID {student.studentId || '—'}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span style={badge}>{student.studentType}</span>
            <StatusBadge>{student.workflowStatus}</StatusBadge>
            <StatusBadge>{student.accountStatus}</StatusBadge>
            <StatusBadge>{student.academicStanding}</StatusBadge>
          </div>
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
