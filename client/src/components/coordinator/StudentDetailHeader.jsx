const badge = {
  display: 'inline-block',
  padding: '2px 10px',
  borderRadius: 999,
  fontSize: 13,
  border: '1px solid var(--accent-border)',
  background: 'var(--accent-bg)',
  color: 'var(--text-h)',
};

/* Req 9 — summary header of the student details page. */
export default function StudentDetailHeader({ student, canAssignAdvisor, onAssignAdvisor }) {
  const isAdvising = student.studentType === 'Advising Student';

  return (
    <header style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 20, marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28, color: 'var(--text-h)' }}>{student.fullName}</h1>
          <p style={{ margin: '4px 0 12px' }}>{student.email} · ID {student.studentId || '—'}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span style={badge}>{student.studentType}</span>
            <span style={badge}>{student.workflowStatus}</span>
            <span style={badge}>{student.accountStatus}</span>
            <span style={badge}>{student.academicStanding}</span>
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
            {canAssignAdvisor && (
              <button
                type="button"
                onClick={onAssignAdvisor}
                style={{ padding: '6px 12px', border: '1px solid var(--accent)', borderRadius: 6, background: 'transparent', color: 'var(--text-h)', cursor: 'pointer', font: 'inherit' }}
              >
                {student.assignedAdvisor ? 'Reassign advisor' : 'Assign advisor'}
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
