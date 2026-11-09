import { useRef, useState } from 'react';
import Modal from '../admin/Modal';
import { deleteGraduationDraft } from '../../api/graduationPlanApi';

export default function DeleteGradPlanDialog({ plan, onClose, onSuccess }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const inFlight = useRef(false);
  async function remove() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try { await deleteGraduationDraft(plan._id, plan.updatedAt); onSuccess(); onClose(); }
    catch (failure) { setError(failure.response?.data?.message || 'Could not delete the draft.'); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <Modal title="Delete private draft?" role="alertdialog" onClose={onClose} busy={busy}>
    <p>Delete the graduation-plan draft for {plan.student?.fullName || 'this student'}? This permanently removes this draft.</p>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="actions"><button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button type="button" className="danger" onClick={remove} disabled={busy}>{busy ? 'Deleting...' : 'Delete draft'}</button></div>
  </Modal>;
}
