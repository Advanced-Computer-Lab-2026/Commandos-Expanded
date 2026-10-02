import { useEffect, useState } from 'react';
import { listAdvisors } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import AddAdvisorModal from '../../components/coordinator/AddAdvisorModal';
import RemoveAdvisorDialog from '../../components/coordinator/RemoveAdvisorDialog';

const cell = { padding: '10px 12px', borderBottom: '1px solid var(--border)', textAlign: 'left' };

/* Req 11, 12 — advisors in the advising system, with add and remove actions. */
export default function AdvisorManagementPage() {
  const [advisors, setAdvisors] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    listAdvisors()
      .then((result) => {
        if (cancelled) return;
        setAdvisors(result);
        setError('');
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err, 'Could not load advisors'));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const emailNote = (sent) => (sent ? 'A notification email was sent.' : 'The notification email could not be sent.');

  return (
    <div style={{ padding: 24, maxWidth: 960, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <h1 style={{ color: 'var(--text-h)', margin: 0 }}>Advisor management</h1>
        <button type="button" onClick={() => setAdding(true)}>Add advisor</button>
      </div>

      {notice && <p role="status" style={{ border: '1px solid var(--accent-border)', background: 'var(--accent-bg)', borderRadius: 6, padding: '8px 12px' }}>{notice}</p>}
      {error && <p style={{ color: '#c0392b' }}>{error}</p>}

      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 16 }}>
        <thead>
          <tr>
            <th style={cell}>Name</th>
            <th style={cell}>GUC email</th>
            <th style={cell}>Students</th>
            <th style={cell} />
          </tr>
        </thead>
        <tbody>
          {advisors === null && <tr><td style={cell} colSpan={4}>Loading…</td></tr>}
          {advisors?.length === 0 && <tr><td style={cell} colSpan={4}>No advisors in the advising system.</td></tr>}
          {advisors?.map((a) => (
            <tr key={a.id}>
              <td style={{ ...cell, color: 'var(--text-h)' }}>{a.fullName}</td>
              <td style={cell}>{a.email}</td>
              <td style={cell}>{a.studentCount}</td>
              <td style={{ ...cell, textAlign: 'right' }}>
                <button type="button" onClick={() => setRemoving(a)}>Remove</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {adding && (
        <AddAdvisorModal
          onClose={() => setAdding(false)}
          onAdded={({ advisor, emailSent }) => {
            setAdding(false);
            setNotice(`${advisor.fullName} was added to the advising system. ${emailNote(emailSent)}`);
            reload();
          }}
        />
      )}
      {removing && (
        <RemoveAdvisorDialog
          advisor={removing}
          onClose={() => setRemoving(null)}
          onRemoved={({ advisor, unassignedStudents, emailSent }) => {
            setRemoving(null);
            setNotice(`${advisor.fullName} was removed from the advising system (${unassignedStudents} student(s) unassigned). ${emailNote(emailSent)}`);
            reload();
          }}
        />
      )}
    </div>
  );
}
