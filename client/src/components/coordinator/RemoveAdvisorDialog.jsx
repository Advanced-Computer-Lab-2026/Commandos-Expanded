import { useState } from 'react';
import { CalendarX, FileClock, LockKeyhole, Mail, Trash2, Users } from 'lucide-react';
import { removeAdvisor } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import ModalShell from './ModalShell';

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
    <ModalShell title={`Remove ${advisor.fullName}`} subtitle={advisor.email} onClose={onClose} busy={submitting} role="alertdialog">
      <div className="add-advisor-form remove-advisor-form">


        <div className="remove-advisor-impact">
          <p className="is-strong"><Users size={16} aria-hidden="true" /><span>{students === 1 ? '1 student will become unassigned.' : students > 0 ? `${students} students will become unassigned.` : 'This advisor has no assigned students.'}</span></p>
          <p><CalendarX size={16} aria-hidden="true" /><span>Upcoming advising meetings will be cancelled and the students will be notified in the portal.</span></p>
          <p><LockKeyhole size={16} aria-hidden="true" /><span>The advisor will be signed out and will lose sign-in access until they are added to the roster again.</span></p>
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
