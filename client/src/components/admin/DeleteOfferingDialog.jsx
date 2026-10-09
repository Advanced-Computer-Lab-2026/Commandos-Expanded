import Modal from './Modal';
export default function DeleteOfferingDialog({ offering, busy, error, onConfirm, onClose }) {
  const assigned = offering.slots?.some(slot => slot.assignedStudentCount > 0);
  return <Modal title="Delete course offering" subtitle={offering.course?.code + ' · ' + offering.course?.name} busy={busy} onClose={onClose}>
    <p>{assigned ? 'Move or remove assigned students before deleting this offering.' : 'Delete this offering and all its slots? Schedule and template references will be checked before deletion.'}</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="danger" disabled={busy || assigned} onClick={() => onConfirm(offering)}>{busy ? 'Deleting…' : 'Delete offering'}</button></footer>
  </Modal>;
}
