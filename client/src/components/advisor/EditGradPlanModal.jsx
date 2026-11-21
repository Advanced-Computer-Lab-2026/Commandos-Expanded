import ConfirmDialog from '../layout/ConfirmDialog';
import { useEffect, useRef, useState } from 'react';
import Modal from '../admin/Modal';
import PlanTermAssignmentGrid from './PlanTermAssignmentGrid';
import SavePrivateDraftButton from './SavePrivateDraftButton';
import { getGraduationDraft, updateGraduationDraft } from '../../api/graduationPlanApi';

export default function EditGradPlanModal({ plan, onClose, onSuccess, onDirtyChange }) {
  const [resource, setResource] = useState({ data: null, error: '' });
  const [terms, setTerms] = useState([]);
  const [busy, setBusy] = useState(false);
  const [closeRequested,setCloseRequested] = useState(false);
  const normalize = values => values.map(term=>({academicYear:term.academicYear,termSeason:term.termSeason,courses:term.courses.map(item=>({course:String(item.course?._id??item.course),isExitExam:item.isExitExam===true}))}));
  const dirty = !!resource.data && JSON.stringify(normalize(terms))!==JSON.stringify(normalize(resource.data.plan.termsPlan));
  useEffect(()=>{onDirtyChange?.(dirty);},[dirty,onDirtyChange]);
  const handleClose = () => { if(dirty)setCloseRequested(true); else onClose(); };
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
  return <><Modal variant="workspace" title="Edit private graduation plan" subtitle={resource.data?.context.student.fullName} onClose={handleClose} busy={busy} footer={<><button type="button" className="secondary" disabled={busy} onClick={handleClose}>Cancel</button>{resource.data && <SavePrivateDraftButton busy={busy} onSave={save} />}</>}>
    <div className="planner-modal-body">
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    {!resource.data && !resource.error && <p role="status">Loading draft...</p>}
    {resource.data && <PlanTermAssignmentGrid context={resource.data.context} termsPlan={terms} onChange={setTerms} disabled={busy} />}
    </div>
  </Modal>{closeRequested && <ConfirmDialog title="Discard private-plan changes?" description="These edits have not been saved to the private draft." confirmLabel="Discard changes" onClose={()=>setCloseRequested(false)} onConfirm={onClose} />}</>;
}
