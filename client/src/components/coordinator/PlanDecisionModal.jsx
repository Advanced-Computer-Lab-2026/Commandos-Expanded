import { useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import Modal from '../admin/Modal';
import { decideGraduationPlan } from '../../api/gradPlanGovernanceApi';
import { errorMessage } from '../../api/errorMessage';
import { displayDate } from '../admin/adminHooks';
import StatusBadge from '../layout/StatusBadge';
import StudentRecordSections from './StudentRecordSections';
import PlanTermDetails from './PlanTermDetails';

export default function PlanDecisionModal({ plan, onClose, onSuccess }) {
  const readOnly = plan.status !== 'Submitted';
  const [decision, setDecision] = useState('Accepted');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const review = (event) => {
    event.preventDefault();
    if (!note.trim()) {
      setError('Enter a response note before reviewing this decision.');
      return;
    }
    setError('');
    setConfirming(true);
  };

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await decideGraduationPlan(plan._id, decision, note.trim());
      await onSuccess?.(result.plan);
      onClose();
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save the graduation plan decision.'));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  const history = plan.decisionHistory?.length ? plan.decisionHistory : plan.coordinatorNote || plan.reviewedAt ? [{ decision: plan.status, note: plan.coordinatorNote, reviewedBy: plan.reviewedBy, reviewedAt: plan.reviewedAt }] : [];
  return <Modal variant="sheet"
    title={readOnly ? 'Graduation plan details' : 'Graduation plan review'}
    subtitle={readOnly ? 'Recorded submission and Coordinator response. Private draft changes are not shown.' : 'Review the submitted plan and provide a response for the Advisor.'}
    onClose={onClose} busy={busy}
    footer={readOnly ? <button type="button" className="secondary" onClick={onClose}>Close</button> : undefined}>
    <div className="window-detail-meta"><strong>{plan.student?.fullName || 'Unknown student'}</strong><StatusBadge>{plan.status}</StatusBadge></div>
    <StudentRecordSections label="Graduation plan sections" sections={[
      { id: 'overview', label: 'Overview', content: <dl className="window-detail-facts">
        <div><dt>Student</dt><dd>{plan.student?.fullName || 'Unknown student'}<small>{plan.student?.studentId || 'Student ID unavailable'}</small></dd></div>
        <div><dt>Advisor</dt><dd>{plan.advisor?.fullName || 'Unknown advisor'}<small>{plan.advisor?.email || 'Email not recorded'}</small></dd></div>
        <div><dt>Submitted</dt><dd>{plan.submittedAt ? displayDate(plan.submittedAt) : 'Date unavailable'}</dd></div>
        <div><dt>Review date</dt><dd>{plan.reviewedAt ? displayDate(plan.reviewedAt) : 'Awaiting review'}</dd></div>
      </dl> },
      { id: 'terms', label: 'Planned Terms', content: <PlanTermDetails plan={plan} /> },
      { id: 'history', label: 'Decision History', content: <>
        <h3>Coordinator responses</h3>
        {!history.length ? <p>No Coordinator decision has been recorded yet.</p> : <ol className="plan-decision-history">{history.map((entry, index) => <li key={entry._id || index}>
          <strong>{entry.decision || 'Decision recorded'}</strong><p>{entry.note || 'No response note recorded.'}</p><small>{entry.reviewedBy?.fullName || (String(entry.reviewedAt) === String(plan.reviewedAt) ? plan.reviewedBy?.fullName : '') || 'Coordinator'}{entry.reviewedAt ? ` · ${displayDate(entry.reviewedAt)}` : ''}</small>
        </li>)}</ol>}
      </> },
      ...(!readOnly ? [{ id: 'review', label: 'Review Decision', content: <form className="plan-review-form" onSubmit={review}>
        <fieldset className="plan-decision-options" disabled={busy || confirming}>
          <legend>Decision</legend>
          <label className={decision === 'Accepted' ? 'selected accept' : ''}>
            <input
              type="radio"
              name="plan-decision"
              value="Accepted"
              checked={decision === 'Accepted'}
              onChange={() => setDecision('Accepted')}
            />
            <span><CheckCircle2 size={17} /> Accept</span>
            <small>Confirms the student can complete the remaining graduation requirements within one year.</small>
          </label>
          <label className={decision === 'Rejected' ? 'selected reject' : ''}>
            <input
              type="radio"
              name="plan-decision"
              value="Rejected"
              checked={decision === 'Rejected'}
              onChange={() => setDecision('Rejected')}
            />
            <span><XCircle size={17} /> Reject</span>
            <small>Returns the plan to its creating Advisor as a private draft for correction.</small>
          </label>
        </fieldset>

        <label className="plan-decision-note">
          Coordinator response note
          <textarea
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setError('');
            }}
            maxLength={2000}
            rows={4}
            placeholder="Explain the decision for the Advisor..."
            required
            disabled={busy || confirming}
          />
          <small>{note.trim().length}/2000 characters</small>
        </label>

        {confirming && (
          <div className={`plan-decision-confirmation ${decision === 'Rejected' ? 'reject' : 'accept'}`} role="status">
            <strong>Confirm {decision === 'Accepted' ? 'acceptance' : 'rejection'}?</strong>
            <p>
              {decision === 'Accepted'
                ? 'This plan will be accepted and can no longer be resubmitted.'
                : 'This plan will leave the Coordinator list and return to the Advisor as a private draft.'}
            </p>
            <blockquote>{note.trim()}</blockquote>
          </div>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}

        <footer className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {confirming ? (
            <>
              <button type="button" className="secondary" onClick={() => setConfirming(false)} disabled={busy}>
                Back to edit
              </button>
              <button
                type="button"
                className={decision === 'Rejected' ? 'danger' : 'primary'}
                onClick={confirm}
                disabled={busy}
              >
                {busy ? <><Loader2 size={16} className="spin" /> Saving...</> : `Confirm ${decision === 'Accepted' ? 'acceptance' : 'rejection'}`}
              </button>
            </>
          ) : (
            <button type="submit" className="primary" disabled={busy}>
              Review decision
            </button>
          )}
        </footer>
      </form> }] : []),
    ]} />
  </Modal>;
}
