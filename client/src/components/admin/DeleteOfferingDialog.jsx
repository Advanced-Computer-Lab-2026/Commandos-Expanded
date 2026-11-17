import { AlertTriangle, Trash2 } from 'lucide-react';
import Modal from './Modal';
export default function DeleteOfferingDialog({ offering, busy, error, onConfirm, onClose }) {
  const assigned = offering.slots?.some(slot => slot.assignedStudentCount > 0);
  return <Modal title="Delete course offering" subtitle={offering.course?.code + ' · ' + offering.course?.name} busy={busy} onClose={onClose} showClose={false}>
    <div className="popup-form">
      <div className="popup-hero is-danger">
        <span className="popup-hero-badge is-danger" aria-hidden="true"><Trash2 size={22} /></span>
        <div><strong>{offering.course?.code}</strong><span>{offering.course?.name}</span></div>
        <span className="popup-hero-pill is-danger">{assigned ? 'Cannot be deleted yet' : 'Cannot be undone'}</span>
      </div>
      <div className="popup-fields">
        <section className={`popup-card${assigned ? ' is-danger' : ''}`}><h3>{assigned ? 'Students are assigned' : 'Permanent deletion'}</h3>
          {assigned
            ? <p className="popup-note"><AlertTriangle size={16} aria-hidden="true" /><span>Move or remove assigned students before deleting this offering.</span></p>
            : <p className="popup-body-text">Delete this offering and all its slots? Schedule and template references will be checked before deletion.</p>}
        </section>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="danger" disabled={busy || assigned} onClick={() => onConfirm(offering)}>{busy ? 'Deleting…' : 'Delete offering'}</button></footer>
    </div>
  </Modal>;
}
