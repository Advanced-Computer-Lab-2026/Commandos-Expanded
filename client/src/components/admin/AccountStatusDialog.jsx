import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldCheck, UserCheck, UserX } from 'lucide-react';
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

  const effect = activating ? 'This user will be able to sign in again. They must use a fresh login; previous sessions remain invalid.'
    : 'This user will be unable to sign in or continue using existing sessions. Pending password reset codes will be cancelled.';
  return <Modal title={`${action} account?`} subtitle={activating ? 'Restore access to this account.' : 'Block access to this account.'} onClose={onClose} busy={busy} showClose={false}>
    <div className="popup-form">
      <div className={`popup-hero${activating ? '' : ' is-danger'}`}>
        <span className={`popup-hero-badge${activating ? '' : ' is-danger'}`} aria-hidden="true">{activating ? <UserCheck size={22} /> : <UserX size={22} />}</span>
        <div><strong>{account.fullName}</strong><span>{account.email}</span></div>
        <span className={`popup-hero-pill${activating ? '' : ' is-danger'}`}>{account.role}</span>
      </div>
      <div className="popup-fields">
        <section className="popup-card"><h3>{action} this account</h3>
          <p className="popup-body-text">{action} <strong>{account.fullName}</strong> ({account.email})?</p>
        </section>
        <section className={`popup-card${activating ? '' : ' is-danger'}`}><h3>What happens</h3>
          <p className="popup-note">{activating ? <ShieldCheck size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}<span>{effect}</span></p>
        </section>
        <section className="popup-card"><h3>Your records are safe</h3>
          <p className="popup-body-text">Academic records, schedules, advisor assignments and existing history will be preserved.</p>
        </section>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <footer className="modal-actions">
        <button type="button" className="secondary" disabled={busy} onClick={onClose} data-autofocus>Cancel</button>
        {stale ? <button type="button" className="primary" onClick={onReload}>Reload account</button>
          : <button type="button" className={activating ? 'primary' : 'danger'} disabled={busy} onClick={confirm}>{busy ? 'Saving…' : `${action} account`}</button>}
      </footer>
    </div>
  </Modal>;
}
