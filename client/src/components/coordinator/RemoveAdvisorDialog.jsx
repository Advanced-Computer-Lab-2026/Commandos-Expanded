import { useState } from 'react';
import { FileClock, Mail, Trash2, Users } from 'lucide-react';
import { removeAdvisor } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import ModalShell from './ModalShell';

const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('');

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
      setError(err.response ? errorMessage(err, 'Could not remove advisor') : 'The server took too long to answer. The advisor may already have been removed, so close this window and refresh the page to check.');
      setSubmitting(false);
    }
  };

  const students = advisor.studentCount || 0;
  return (
    <ModalShell title="Remove advisor" subtitle="Check the impact below before you confirm." onClose={onClose} busy={submitting} role="alertdialog">
      <div className="add-advisor-form remove-advisor-form">
        <p className="remove-advisor-lead">You are about to remove <strong>{advisor.fullName}</strong> from the advising system.</p>

        <div className="add-advisor-found is-danger">
          <span className="add-advisor-avatar" aria-hidden="true">{initials(advisor.fullName)}</span>
          <div><strong>{advisor.fullName}</strong><span>{advisor.email}</span></div>
          <span className="add-advisor-state is-danger"><Users size={14} aria-hidden="true" /> {students} {students === 1 ? 'student' : 'students'}</span>
        </div>

        <div className="remove-advisor-impact">
          <p className="is-strong"><Users size={16} aria-hidden="true" /><span>{students > 0 ? `${students} assigned student(s) will be left without an advisor. ` : ''}All assigned students will be unassigned.</span></p>
          <p><FileClock size={16} aria-hidden="true" /><span>Their previous actions stay in the schedule activity history.</span></p>
          <p><Mail size={16} aria-hidden="true" /><span>They will be notified by email.</span></p>
        </div>

        {error && <p className="add-advisor-error" role="alert">{error}</p>}
        <div className="add-advisor-actions">
          <button type="button" className="add-advisor-cancel" onClick={onClose} disabled={submitting}>Cancel</button>
          <button type="button" className="add-advisor-submit is-danger" onClick={handleRemove} disabled={submitting}>
            <Trash2 size={16} aria-hidden="true" /> {submitting ? 'Removing…' : 'Remove advisor'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
