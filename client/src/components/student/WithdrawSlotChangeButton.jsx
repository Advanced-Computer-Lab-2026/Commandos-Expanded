import { useState } from 'react';
import { withdrawSlotChangeRequest } from '../../api/slotChangeAdjudicationApi';
import { errorMessage } from '../../api/errorMessage';
import Modal from '../admin/Modal';

/*
 * Req 42: lets an advising student withdraw their own Pending slot-change request. Renders nothing for any other status.
 *
 * Drop-in for the student's request list (Req 41, MySlotChangeRequestsList), whose items already carry `id` and `status`:
 *
 *   <WithdrawSlotChangeButton request={request} onWithdrawn={refresh} />
 *
 * Withdrawing asks for a confirmation first, and keeps working after the advising deadline.
 */
export default function WithdrawSlotChangeButton({ request, onWithdrawn }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (request.status !== 'Pending') return null;

  async function withdraw() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await withdrawSlotChangeRequest(request.id);
      setConfirming(false);
      onWithdrawn?.(result.request);
    } catch (failure) {
      setError(errorMessage(failure, 'Could not withdraw this request.'));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return <div className="withdraw-slot-change">
    <button type="button" className="secondary" disabled={busy} onClick={() => setConfirming(true)}>Withdraw request</button>
    {confirming && <Modal title="Withdraw this request?" role="alertdialog" busy={busy} onClose={() => setConfirming(false)}>
      <div className="portal-record-body portal-confirm-body">
        <p>Your schedule stays as it is, and you can submit a new request later.</p>
      </div>
      <footer className="modal-actions">
        <button data-autofocus type="button" className="secondary" disabled={busy} onClick={() => setConfirming(false)}>Keep request</button>
        <button type="button" className="danger" disabled={busy} onClick={withdraw}>{busy ? 'Withdrawing…' : 'Yes, withdraw'}</button>
      </footer>
    </Modal>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
