import Modal from '../admin/Modal';
export default function UnsavedChangesDialog({ guard, busy = false, onReview }) {
  if (!guard.open) return null;
  return <Modal title="Unsaved changes" subtitle="Your changes have not been saved." onClose={guard.stay} busy={busy}>
    <div className="portal-record-body"><p>Keep editing, or discard these changes before leaving this workspace.</p>
      <div className="actions"><button data-autofocus type="button" className="secondary" disabled={busy} onClick={guard.stay}>Keep editing</button>
        <button type="button" className="danger" disabled={busy} onClick={guard.discard}>Discard changes</button>
        {onReview && <button type="button" className="primary" disabled={busy} onClick={() => { guard.stay(); onReview(); }}>Review & save</button>}
      </div>
    </div>
  </Modal>;
}
