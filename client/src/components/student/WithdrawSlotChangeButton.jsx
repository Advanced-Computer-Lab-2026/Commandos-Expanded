import { useState } from 'react';
import { withdrawSlotChangeRequest } from '../../api/slotChangeAdjudicationApi';
import { errorMessage } from '../../api/errorMessage';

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
    setBusy(true);
    setError('');
    try {
      const result = await withdrawSlotChangeRequest(request.id);
      onWithdrawn?.(result.request);
    } catch (failure) {
      setError(errorMessage(failure, 'Could not withdraw this request.'));
      setBusy(false);
      setConfirming(false);
    }
  }

  return <div className="withdraw-slot-change">
    {!confirming && <button type="button" className="secondary slot-change-withdraw" onClick={() => setConfirming(true)}>Withdraw request</button>}
    {confirming && <div role="alertdialog" aria-label="Confirm withdrawal">
      <p>Withdraw this request? Your schedule stays as it is, and you can submit a new request later.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="danger" disabled={busy} onClick={withdraw}>{busy ? 'Withdrawing…' : 'Yes, withdraw'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setConfirming(false)}>Keep request</button>
      </div>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
