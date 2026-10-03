import Modal from '../admin/Modal';

export default function ModalShell({ title, onClose, busy = false, role = 'dialog', children }) {
  return <Modal title={title} subtitle="Advisor roster and student assignments." onClose={onClose} busy={busy} role={role}><div className="modal-body coordinator-dialog">{children}</div></Modal>;
}
