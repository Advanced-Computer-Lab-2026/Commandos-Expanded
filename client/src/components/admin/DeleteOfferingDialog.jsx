import { AlertTriangle, Trash2 } from 'lucide-react';
import Modal from './Modal';
export default function DeleteOfferingDialog({ offering, busy, error, onConfirm, onClose }) {
  const assigned = offering.slots?.some(slot => slot.assignedStudentCount > 0);
  return <Modal title="Delete course offering" bare busy={busy} onClose={onClose} showClose={false}>
    <div className="popup-form">
      <section className="confirmation-record-card">
      <div className="popup-hero">
        <span className="popup-hero-badge" aria-hidden="true"><Trash2 size={22} /></span>
        <div><strong>{offering.course?.code}</strong><span>{offering.course?.name}</span></div>
        <span className="popup-hero-pill">{assigned ? 'Cannot be deleted yet' : 'Cannot be undone'}</span>
      </div>
      <div className="popup-fields">
        <section><h3>Permanent deletion</h3>
          <p className="popup-body-text">You are about to permanently delete this offering and all its slots.</p>
          <p className="popup-body-text">{offering.term?.name || offering.season} · {offering.academicYear}</p>
        </section>
        <section><h3>Before you delete</h3>
          {assigned
            ? <p className="popup-note"><AlertTriangle size={16} aria-hidden="true" /><span>Move or remove assigned students before deleting this offering.</span></p>
            : <p className="popup-note"><AlertTriangle size={16} aria-hidden="true" /><span>Schedule and template references will be checked before deletion.</span></p>}
        </section>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      </section>
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Keep offering</button><button type="button" className="danger" disabled={busy || assigned} onClick={() => onConfirm(offering)}>{busy ? 'Deleting…' : 'Delete offering'}</button></footer>
    </div>
  </Modal>;
}
