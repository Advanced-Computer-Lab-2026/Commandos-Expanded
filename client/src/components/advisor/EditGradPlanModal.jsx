import { useEffect, useRef, useState } from 'react';
import Modal from '../admin/Modal';
import PlanTermAssignmentGrid from './PlanTermAssignmentGrid';
import SavePrivateDraftButton from './SavePrivateDraftButton';
import { getGraduationDraft, updateGraduationDraft } from '../../api/graduationPlanApi';

export default function EditGradPlanModal({ plan, onClose, onSuccess }) {
  const [resource, setResource] = useState({ data: null, error: '' });
  const [terms, setTerms] = useState([]);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    getGraduationDraft(plan._id, controller.signal).then(data => {
      if (!controller.signal.aborted) { setResource({ data, error: '' }); setTerms(data.plan.termsPlan); }
    }).catch(error => { if (!controller.signal.aborted) setResource({ data: null, error: error.response?.data?.message || 'Could not load this draft.' }); });
    return () => controller.abort();
  }, [plan._id]);
  async function save(requireComplete) {
    if (inFlight.current || !resource.data) return;
    inFlight.current = true; setBusy(true); setResource(previous => ({ ...previous, error: '' }));
    try {
      const termsPlan = terms.map(term => ({ academicYear: term.academicYear, termSeason: term.termSeason,
        courses: term.courses.map(item => ({ course: String(item.course?._id ?? item.course), isExitExam: item.isExitExam === true })) }));
      await updateGraduationDraft(plan._id, { termsPlan, requireComplete, updatedAt: resource.data.plan.updatedAt });
      onSuccess(); onClose();
    } catch (error) { setResource(previous => ({ ...previous, error: error.response?.data?.message || 'Could not save the draft.' })); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <Modal title="Edit private graduation plan" onClose={onClose} busy={busy}>
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    {!resource.data && !resource.error && <p role="status">Loading draft...</p>}
    {resource.data && <><p>{resource.data.context.student.fullName}</p>
      <PlanTermAssignmentGrid context={resource.data.context} termsPlan={terms} onChange={setTerms} disabled={busy} />
      <SavePrivateDraftButton busy={busy} onSave={save} /></>}
    <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button>
  </Modal>;
}
