import RefreshButton from '../../components/layout/RefreshButton';
import GraduationStudentSelect from '../../components/advisor/GraduationStudentSelect';
import { flushSync } from 'react-dom';
import { useUnsavedChanges } from '../../components/layout/useUnsavedChanges';
import UnsavedChangesDialog from '../../components/layout/UnsavedChangesDialog';
import PortalState from '../../components/layout/PortalState';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useResource } from '../../components/admin/adminHooks';
import PlanTermAssignmentGrid from '../../components/advisor/PlanTermAssignmentGrid';
import DeleteGradPlanDialog from '../../components/advisor/DeleteGradPlanDialog';
import SavePrivateDraftButton from '../../components/advisor/SavePrivateDraftButton';
import SubmitPlanButton from '../../components/advisor/SubmitPlanButton';
import RequestExitExamModal from './RequestExitExamModal';
import { createGraduationDraft, getGraduationDraft, getGraduationPlanContext, listGraduationDrafts, updateGraduationDraft } from '../../api/graduationPlanApi';
import '../../components/advising/advising.css';

const loadDrafts = (_query, signal) => listGraduationDrafts(signal);
const editableTerms = values => values.map(term => ({ academicYear: term.academicYear, termSeason: term.termSeason,
  courses: term.courses.map(item => ({ course: String(item.course?._id ?? item.course), isExitExam: item.isExitExam === true })) }));

export default function GraduationPlanBuilderPage() {
  const drafts = useResource(loadDrafts);
  const [chosenStudent, setChosenStudent] = useState(null);
  const [examStudent, setExamStudent] = useState('');
  const [query,setQuery] = useSearchParams();
  const studentId = query.get('student') || '';
  const draftId = query.get('draft') || '';
  const setStudentId = value => setQuery(value ? {student:value} : {}, {replace:true});
  const resourceKey = `${studentId}:${draftId}`;
  const [loadedResource, setResource] = useState({ data: null, error: '' });
  const resource = loadedResource.key === resourceKey ? loadedResource : { data: null, error: '' };
  const [terms, setTerms] = useState([]), [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(''), [editing, setEditing] = useState(null), [deleting, setDeleting] = useState(null);
  const inFlight = useRef(false);
  useEffect(() => {
    if (!studentId && !draftId) return;
    const controller = new AbortController();
    const request = draftId ? getGraduationDraft(draftId, controller.signal) : getGraduationPlanContext(studentId, controller.signal);
    request.then(data => {
      if (!controller.signal.aborted) {
        setResource({ key: `${studentId}:${draftId}`, data: draftId ? data.context : data, error: '' });
        setEditing(draftId ? data.plan : null);
        setTerms(draftId ? editableTerms(data.plan.termsPlan) : []);
      }
    }).catch(error => { if (!controller.signal.aborted) setResource({ key: `${studentId}:${draftId}`, data: null, error: error.response?.data?.message || 'Could not load planning information.' }); });
    return () => controller.abort();
  }, [studentId, draftId]);

  const dirty = !!resource.data && (editing ? JSON.stringify(editableTerms(terms)) !== JSON.stringify(editableTerms(editing.termsPlan)) : terms.some(term => term.courses.length));
  const guard = useUnsavedChanges(dirty || busy, () => { setTerms(editing ? editableTerms(editing.termsPlan) : []); });
  function selectStudent(value) { setStudentId(value); setEditing(null); setResource({ data: null, error: '' }); setTerms([]); setNotice(''); }
  function editPlan(plan) {
    setResource({ data: null, error: '' }); setTerms([]); setEditing(null); setNotice('');
    setQuery({ draft: plan._id });
    document.querySelector('.graduation-builder h1')?.focus();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function changed(message) { setNotice(message); drafts.reload(); }
  async function save(requireComplete) {
    if (inFlight.current || !resource.data) return;
    inFlight.current = true; setBusy(true); setNotice(''); setResource(previous => ({ ...previous, error: '' }));
    try {
      const result = editing
        ? await updateGraduationDraft(editing._id, { termsPlan: editableTerms(terms), requireComplete, updatedAt: editing.updatedAt })
        : await createGraduationDraft({ studentId, termsPlan: editableTerms(terms), requireComplete });
      changed(result.complete ? 'Complete plan saved as a private draft. It has not been submitted.'
        : `Private draft saved. ${result.unassignedCourses.length} courses remain unassigned.`);
      // Clear the in-flight guard before our own successful navigation.
      flushSync(() => { setTerms([]); setEditing(null); setResource({data:null,error:''}); setBusy(false); });
      setStudentId('');
    } catch (error) { setResource(previous => ({ ...previous, error: error.response?.data?.message || 'Could not save the plan.' })); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <div className="advising-content graduation-builder">
    <div className="page-heading"><div><h1 tabIndex={-1}>{draftId ? 'Edit graduation plan' : 'Graduation plan builder'}</h1>
      <p>Create a plan for the next Winter, Spring and Summer terms. Drafts are private to your advisor account.</p></div>
      <Link className="secondary" to="/advisor/graduation-plans">Submitted plans and decisions</Link></div>
    {notice && <p role="status" className="info-strip">{notice}</p>}
    <section className="plan-context"><h2>Student & planning context</h2>
      <GraduationStudentSelect value={resource.data?.student.id || studentId} student={resource.data?.student || (chosenStudent?._id === studentId ? chosenStudent : null)} disabled={busy || !!draftId}
        onChange={student => guard.request(() => { setChosenStudent(student); selectStudent(student?._id || ''); })} />
      <p className="muted">{draftId ? 'Editing this student’s saved private draft.' : 'Search by name, student ID or email, then select a student.'}</p>
      {draftId && <button type="button" className="secondary" disabled={busy} onClick={() => guard.request(() => selectStudent(''))}>Cancel editing</button>}
      {(studentId || draftId) && !resource.data && !resource.error && <p role="status">Loading remaining courses and planning limits...</p>}
      {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
      {resource.data && <><div className="portal-form-actions"><SavePrivateDraftButton busy={busy} onSave={save} />
        <button type="button" className="secondary" disabled={busy} onClick={() => setExamStudent(resource.data.student.id)}>Exit-exam eligibility and requests</button></div>
        {editing?.coordinatorNote && <p>Coordinator feedback: {editing.coordinatorNote}</p>}
        <PlanTermAssignmentGrid key={draftId || studentId} context={resource.data} termsPlan={terms} onChange={setTerms} disabled={busy} /></>}
    </section>
    <section className="private-plans-section"><h2>My private drafts</h2>
      <RefreshButton label="Refresh drafts" onClick={drafts.reload} disabled={drafts.loading} />
      {drafts.loading && <p role="status">Loading drafts...</p>}
      {drafts.error && <p role="alert" className="form-error">{drafts.error}</p>}
      {drafts.data?.plans.length === 0 && <PortalState title="No private drafts" description="Select a student above to begin a private graduation plan." />}
      {drafts.data?.plans.map(plan => <article key={plan._id} className="private-plan-row">
        <strong>{plan.student?.fullName || 'Student unavailable'} - Private Draft</strong>
        <p>{plan.termsPlan.reduce((sum, term) => sum + term.courses.length, 0)} course assignments</p>
        {plan.coordinatorNote && <p>Coordinator feedback: {plan.coordinatorNote}</p>}
        <div className="actions"><button type="button" className="secondary" disabled={busy || draftId === plan._id} onClick={() => guard.request(() => editPlan(plan))}>Edit</button>
          <button type="button" className="danger" disabled={busy || draftId === plan._id} onClick={() => setDeleting(plan)}>Delete</button>
          <button type="button" className="secondary" onClick={() => setExamStudent(plan.student?._id)}>Exit-exam requests</button>
          {draftId !== plan._id && <SubmitPlanButton plan={plan} onSuccess={() => changed('Plan submitted. It is read-only while awaiting the coordinator decision.')} />}</div>
      </article>)}
    </section>
    <UnsavedChangesDialog guard={guard} busy={busy} onReview={resource.data ? () => save(false) : undefined} />
    {deleting && <DeleteGradPlanDialog plan={deleting} onClose={() => setDeleting(null)} onSuccess={() => changed('Private draft deleted.')} />}
    {examStudent && <RequestExitExamModal studentId={examStudent} onClose={() => {
      setExamStudent('');
      if (resource.data) getGraduationPlanContext(resource.data.student.id).then(data => setResource(previous => previous.key === resourceKey ? { ...previous, data } : previous))
        .catch(error => setResource(previous => previous.key === resourceKey ? { ...previous, error: error.response?.data?.message || 'Could not refresh planning information.' } : previous));
    }}
      onSuccess={() => changed('Exit-exam request submitted for coordinator review.')} />}
  </div>;
}
