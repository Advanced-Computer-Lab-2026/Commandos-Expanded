import { useState } from 'react';
import { decideSlotChangeRequest } from '../../api/slotChangeAdjudicationApi';
import { errorMessage } from '../../api/errorMessage';
import { formatSlot } from './slotFormat';
import ConfirmDialog from '../layout/ConfirmDialog';

/*
 * Req 48: approve (with the slot chosen in the comparison) or reject a pending request, with an optional response note.
 * Each decision asks for a confirmation first because it cannot be undone from this screen.
 * `onDecided` is called after the server accepted the decision.
 */
export default function SlotDecisionActions({ requestId, studentName, schedule, decision, comparison, selectedSlotId, onDecided }) {
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const chosen = comparison?.alternatives.find(slot => slot.slotId === selectedSlotId);
  const approveReady = decision.canApprove && !comparison?.stale && Boolean(chosen?.eligible);
  const hint = !decision.canApprove ? decision.approveBlockedReason
    : comparison?.stale ? 'Approval is not possible because the student\'s assigned slot has changed. You can still reject the request.'
      : !chosen ? 'Choose an available slot above to enable approval.' : '';

  async function submit(kind) {
    setBusy(true);
    setError('');
    const body = kind === 'Approved'
      ? { decision: kind, responseNote: note, replacementSlotId: selectedSlotId, expectedScheduleVersion: schedule.version }
      : { decision: kind, responseNote: note };
    try {
      await decideSlotChangeRequest(requestId, body);
      onDecided();
    } catch (failure) {
      setError(errorMessage(failure, 'Could not save the decision.'));
      setBusy(false);
      setConfirming(null);
    }
  }

  return <div className="sc-decision">
    <label>Response note (optional)
      <textarea rows={3} maxLength={2000} value={note} disabled={busy} placeholder="Visible to the student with the decision"
        onChange={event => setNote(event.target.value)} />
    </label>
    {error && <div role="alert" className="sc-decision__error">
      <p className="form-error">{error}</p>
      <button type="button" className="secondary" onClick={onDecided}>Reload request</button>
    </div>}
    {hint && !confirming && <p className="muted" role="status">{hint}</p>}

    {!confirming && <div className="sc-decision__actions">
      <button type="button" className="primary" disabled={!approveReady || busy} onClick={() => setConfirming('Approved')}>Approve with selected slot</button>
      <button type="button" className="danger" disabled={!decision.canReject || busy} onClick={() => setConfirming('Rejected')}>Reject request</button>
    </div>}

    {confirming && <ConfirmDialog title="Confirm slot-change decision" description={confirming === 'Approved' ? `Move ${studentName} to ${formatSlot(chosen)}? Their schedule and seat counts update immediately.` : `Reject this request? ${studentName} keeps the current slot.`} confirmLabel={confirming === 'Approved' ? 'Confirm approval' : 'Confirm rejection'} destructive={confirming === 'Rejected'} busy={busy} onConfirm={() => submit(confirming)} onClose={() => setConfirming(null)} />}
  </div>;
}
