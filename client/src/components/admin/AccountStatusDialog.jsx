import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import { setAccountStatus } from '../../api/userAccountApi';
import { errorMessage } from '../../api/errorMessage';

export default function AccountStatusDialog({ account, onClose, onSuccess, onReload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const pending = useRef(null);
  const activating = !account.isActive;
  const action = activating ? 'Activate' : 'Deactivate';
  useEffect(() => () => pending.current?.abort(), []);

  async function confirm() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true); setError('');
    try {
      const updated = await setAccountStatus(account._id, { isActive: activating, updatedAt: account.updatedAt }, controller.signal);
      if (!controller.signal.aborted) onSuccess(updated);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(errorMessage(failure));
        setStale(failure.response?.status === 409 || failure.response?.status === 404);
      }
    } finally {
      if (!controller.signal.aborted) { pending.current = null; setBusy(false); }
    }
  }

  return <Modal title={`${action} account?`} onClose={onClose} busy={busy}>
    <div className="modal-body">
      <p>{action} <strong>{account.fullName}</strong> ({account.email})?</p>
      <p>{activating ? 'This user will be able to sign in again. They must use a fresh login; previous sessions remain invalid.'
        : 'This user will be unable to sign in or continue using existing sessions. Pending password reset codes will be cancelled.'}</p>
      <p className="help">Academic records, schedules, advisor assignments and existing history will be preserved.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
    <footer className="modal-actions">
      <button type="button" className="secondary" disabled={busy} onClick={onClose} data-autofocus>Cancel</button>
      {stale ? <button type="button" className="primary" onClick={onReload}>Reload account</button>
        : <button type="button" className={activating ? 'primary' : 'danger'} disabled={busy} onClick={confirm}>{busy ? 'Saving…' : `${action} account`}</button>}
    </footer>
  </Modal>;
}
