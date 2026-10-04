import { useEffect, useState } from 'react';
import { assignAdvisor, listAdvisors } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import ModalShell from './ModalShell';
import * as s from './advisorModalStyles';

/* Req 14 — assign or reassign an advisor to an advising student. */
export default function AssignAdvisorModal({ student, onClose, onAssigned }) {
  const currentId = student.assignedAdvisor?.id;
  const [advisors, setAdvisors] = useState(null);
  const [selected, setSelected] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    listAdvisors()
      .then(result => setAdvisors(result.filter(advisor => advisor.isAdvisingActive)))
      .catch((err) => {
        setAdvisors([]);
        setError(errorMessage(err, 'Could not load advisors'));
      });
  }, []);

  const canSubmit = selected && selected !== currentId && !submitting;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError('');
    try {
      const result = await assignAdvisor(student.id, selected);
      onAssigned(result);
    } catch (err) {
      setError(errorMessage(err, 'Could not assign advisor'));
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title={currentId ? 'Reassign advisor' : 'Assign advisor'} onClose={onClose} busy={submitting}>
      <form onSubmit={handleSubmit}>
        <p style={{ margin: '0 0 12px' }}>
          Student: <strong style={{ color: 'var(--text-h)' }}>{student.fullName}</strong>
          {currentId && <> — currently {student.assignedAdvisor.fullName}</>}
        </p>
        {advisors === null && <p style={s.hintText}>Loading advisors…</p>}
        {advisors?.length === 0 && !error && <p style={s.hintText}>No advisors are in the advising system yet.</p>}
        <div style={{ maxHeight: 260, overflowY: 'auto', display: 'grid', gap: 6 }}>
          {advisors?.map((a) => (
            <label
              key={a.id}
              style={{
                display: 'flex',
                gap: 12,
                alignItems: 'center',
                padding: '12px 14px',
                border: '2px solid',
                borderRadius: 8,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                borderColor: selected === a.id ? 'var(--accent)' : 'var(--border)',
                backgroundColor: selected === a.id ? 'rgba(38, 99, 220, 0.05)' : 'transparent',
              }}
            >
              <input
                type="radio"
                name="advisor"
                value={a.id}
                checked={selected === a.id}
                onChange={() => setSelected(a.id)}
                style={{
                  width: '18px',
                  height: '18px',
                  cursor: 'pointer',
                  accentColor: 'var(--accent)',
                }}
              />
              <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <span style={{
                  color: 'var(--text-h)',
                  fontSize: '16px',
                  fontWeight: 600,
                  lineHeight: '1.4'
                }}>
                  {a.fullName}
                  {a.id === currentId && <span style={{ marginLeft: '8px', fontSize: '12px', fontWeight: 400, color: '#64748b' }}>(current)</span>}
                </span>
                <span style={{
                  fontSize: '13px',
                  color: '#64748b',
                  marginTop: '2px'
                }}>
                  {a.email} · {a.studentCount} student(s)
                </span>
              </span>
            </label>
          ))}
        </div>
        {error && <p style={s.errorText}>{error}</p>}
        <div style={s.actions}>
          <button type="button" style={s.button} onClick={onClose} disabled={submitting}>Cancel</button>
          <button type="submit" style={{ ...s.primaryButton, opacity: canSubmit ? 1 : 0.5 }} disabled={!canSubmit}>
            {submitting ? 'Saving…' : currentId ? 'Reassign' : 'Assign'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
