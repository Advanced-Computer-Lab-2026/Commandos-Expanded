import { useState } from 'react';
import { removeAdvisor } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import ModalShell from './ModalShell';
import * as s from './advisorModalStyles';

/* Req 12 — confirm removal of an advisor from the advising system by their GUC email. */
export default function RemoveAdvisorDialog({ advisor, onClose, onRemoved }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleRemove = async () => {
    setSubmitting(true);
    setError('');
    try {
      const result = await removeAdvisor(advisor.email);
      onRemoved(result);
    } catch (err) {
      setError(errorMessage(err, 'Could not remove advisor'));
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="Remove advisor" onClose={onClose} busy={submitting} role="alertdialog">
      <div>
        <p style={{ margin: 0 }}>
          Remove <strong style={{ color: 'var(--text-h)' }}>{advisor.fullName}</strong> ({advisor.email}) from the advising system?
        </p>
        <p style={s.hintText}>
          {advisor.studentCount > 0
            ? `${advisor.studentCount} assigned student(s) will be left without an advisor. `
            : ''}
          All assigned students will be unassigned. The advisor's previous actions stay in the schedule activity history, and they will be notified by email.
        </p>
        {error && <p style={s.errorText}>{error}</p>}
        <div style={s.actions}>
          <button type="button" style={s.button} onClick={onClose} disabled={submitting}>Cancel</button>
          <button type="button" style={{ ...s.dangerButton, opacity: submitting ? 0.6 : 1 }} onClick={handleRemove} disabled={submitting}>
            {submitting ? 'Removing…' : 'Remove advisor'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
