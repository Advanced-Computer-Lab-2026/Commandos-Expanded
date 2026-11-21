import Modal from '../admin/Modal';
import { formatMoney } from '../../utils/presentation';

export default function ConfirmInstallmentDialog({ amount, busy = false, error, onConfirm, onCancel }) {
  return <Modal title="Add to next installment?" onClose={onCancel} busy={busy} role="alertdialog">
    <div className="modal-body">
      <p>Are you sure you want to add <strong>{formatMoney(amount)}</strong> to your next installment? This confirms the amount due and activates your approved courses and extra hours.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
    <div className="modal-actions">
      <button type="button" className="secondary" data-autofocus disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="button" className="primary" disabled={busy} onClick={onConfirm}>{busy ? 'Confirming…' : 'Confirm installment'}</button>
    </div>
  </Modal>;
}
