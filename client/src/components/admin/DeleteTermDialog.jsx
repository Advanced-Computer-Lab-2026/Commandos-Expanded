import { AlertTriangle, Trash2 } from 'lucide-react';
import Modal from './Modal';

// Confirms deleting an unstarted term. The server refuses terms that have related records and reports why through `error`.
export default function DeleteTermDialog({ term, busy, error, onConfirm, onClose }) {
  return <Modal title={`Are you sure you want to delete ${term.name}?`} subtitle="This permanently removes the term." onClose={onClose} busy={busy} showClose={false}>
    <div className="popup-form">
      <div className="popup-hero is-danger">
        <span className="popup-hero-badge is-danger" aria-hidden="true"><Trash2 size={22} /></span>
        <div><strong>{term.name}</strong><span>{[term.academicYear, term.season].filter(Boolean).join(' · ')}</span></div>
        <span className="popup-hero-pill is-danger">Cannot be undone</span>
      </div>
      <div className="popup-fields">
        <section className="popup-card"><h3>Permanent deletion</h3>
          <p className="popup-body-text">This permanently deletes the unstarted term.</p>
        </section>
        <section className="popup-card is-danger"><h3>Before you delete</h3>
          <p className="popup-note"><AlertTriangle size={16} aria-hidden="true" /><span>Terms with related records cannot be deleted. Remove or reassign those records first.</span></p>
        </section>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <footer className="modal-actions"><button type="button" className="secondary" data-autofocus disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="danger" disabled={busy} onClick={onConfirm}>{busy ? 'Deleting…' : 'Delete term'}</button></footer>
    </div>
  </Modal>;
}
