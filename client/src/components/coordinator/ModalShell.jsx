import Modal from '../admin/Modal';

export default function ModalShell({ title, subtitle = 'Advisor roster and student assignments.', onClose, busy = false, role = 'dialog', children, hideHeadingText = false }) {
  return <Modal hideHeadingText={hideHeadingText} title={title} subtitle={subtitle} onClose={onClose} busy={busy} role={role}><div className="modal-body coordinator-dialog">{children}</div></Modal>;
}
