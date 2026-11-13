import Modal from '../admin/Modal';
export default function ConfirmDialog({ title, description, confirmLabel, onConfirm, onClose, busy = false, confirmDisabled = false, destructive = false, children }) {
  return <Modal title={title} onClose={onClose} busy={busy} role="alertdialog"><div className="portal-record-body"><p>{description}</p>{children}
    <div className="actions"><button data-autofocus type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className={destructive ? 'danger' : 'primary'} disabled={busy || confirmDisabled} onClick={onConfirm}>{busy ? 'Applying…' : confirmLabel}</button></div>
  </div></Modal>;
}
