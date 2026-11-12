import { useEffect, useState } from 'react';
import { listAdvisors } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import AddAdvisorModal from '../../components/coordinator/AddAdvisorModal';
import RemoveAdvisorByEmailModal from '../../components/coordinator/RemoveAdvisorByEmailModal';
import RemoveAdvisorDialog from '../../components/coordinator/RemoveAdvisorDialog';
import { Plus, UserRoundCheck, Trash2 } from 'lucide-react';

const cell = {};

/* Req 11, 12 — advisors in the advising system, with add and remove actions. */
export default function AdvisorManagementPage() {
  const [advisors, setAdvisors] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(null);
  const [removingByEmail, setRemovingByEmail] = useState(false);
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
    <div className="advisor-directory">
      <div className="page-heading">
        <div><p className="eyebrow">ADVISING MANAGEMENT</p><h1>Advisor management</h1><p>Manage the advising roster and support your students.</p></div>
        <div style={{ display: 'flex', gap: 8 }}><button type="button" className="danger" onClick={() => setRemovingByEmail(true)}><Trash2 size={18} />Remove advisor</button>
        <button type="button" className="primary" onClick={() => setAdding({ email: '' })}><Plus size={18} />Add advisor</button></div>
      </div>
      <div className="info-strip"><UserRoundCheck size={22} /><div><strong>The right support for every student</strong><p>Add advisors using their GUC email. Roster changes notify the advisor automatically.</p></div></div>

      {notice && <p role="status" className="success-message">{notice}</p>}
      {error && <p role="alert" className="form-error">{error} <button className="text-button" onClick={reload}>Retry</button></p>}

      <section className="data-card"><div className="table-scroll"><table>
        <caption className="sr-only">Advisors in the advising system</caption>
        <thead>
          <tr>
            <th style={cell}>Name</th>
            <th style={cell}>GUC email</th>
            <th style={cell}>Roster status</th>
            <th style={cell} />
          </tr>
        </thead>
        <tbody>
          {advisors === null && !error && <tr><td className="empty-row" colSpan={4}>Loading…</td></tr>}
          {advisors?.length === 0 && <tr><td className="empty-row" colSpan={4}>No advisor accounts found.</td></tr>}
          {advisors?.map((a) => (
            <tr key={a.id}>
              <td style={{ ...cell, color: 'var(--text-h)' }}>{a.fullName}</td>
              <td style={cell}>{a.email}</td>
              <td style={cell}>{a.isAdvisingActive ? 'In advising roster' : 'Not in advising roster'}</td>
              <td style={{ ...cell, textAlign: 'right' }}>
                {a.isAdvisingActive ? <button type="button" className="text-button danger-text portal-row-action" onClick={() => setRemoving(a)}><Trash2 size={15} />Remove</button> : <button type="button" className="secondary" onClick={() => setAdding(a)}><Plus size={15} />Add to roster</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div></section>

      {adding && (
        <AddAdvisorModal
          initialEmail={adding.email}
          onClose={() => setAdding(null)}
          onAdded={({ advisor, emailSent }) => {
            setAdding(null);
            setNotice(`${advisor.fullName} was added to the advising system. ${emailNote(emailSent)}`);
            reload();
          }}
        />
      )}
      {removingByEmail && <RemoveAdvisorByEmailModal onClose={() => setRemovingByEmail(false)}
        onRemoved={({ advisor, unassignedStudents, emailSent }) => {
          setRemovingByEmail(false);
          setNotice(`${advisor.fullName} was removed (${unassignedStudents} student(s) unassigned). ${emailNote(emailSent)}`);
          reload();
        }} />}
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
