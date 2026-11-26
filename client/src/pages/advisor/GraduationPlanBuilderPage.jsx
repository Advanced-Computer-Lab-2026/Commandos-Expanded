import { useAuth } from '../../context/authSession';
import GraduationPlanStudentPicker from '../../components/advisor/GraduationPlanStudentPicker';
import GraduationPlanSeasonStep from '../../components/advisor/GraduationPlanSeasonStep';
import ApprovedPlanExitExams from '../../components/advisor/ApprovedPlanExitExams';
import UnresolvedPlanExitExams from '../../components/advisor/UnresolvedPlanExitExams';
import { planPlacementIssues } from '../../utils/graduationPlanEligibility';
import './graduationPlanWizard.css';
import { flushSync } from 'react-dom';
import { useUnsavedChanges } from '../../components/layout/useUnsavedChanges';
import UnsavedChangesDialog from '../../components/layout/UnsavedChangesDialog';
import PortalState from '../../components/layout/PortalState';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useResource } from '../../components/admin/adminHooks';
import DeleteGradPlanDialog from '../../components/advisor/DeleteGradPlanDialog';
import SubmitPlanButton from '../../components/advisor/SubmitPlanButton';
import SubmittedGraduationPlans from '../../components/advisor/SubmittedGraduationPlans';
import StatusBadge from '../../components/layout/StatusBadge';
import { formatDateTime } from '../../utils/presentation';
import { createGraduationDraft, getGraduationDraft, getGraduationPlanContext, listGraduationDrafts, updateGraduationDraft } from '../../api/graduationPlanApi';
import { getMySubmittedPlans } from '../../api/gradPlanGovernanceApi';
import '../../components/advising/advising.css';

const loadDrafts = (_query, signal) => listGraduationDrafts(signal);
const loadSubmitted = (_query, signal) => getMySubmittedPlans(signal).then(data => ({ plans: data.plans.filter(plan => plan.status !== 'Private Draft' || plan.submittedAt || plan.coordinatorDecision || plan.decisionHistory?.length) }));
const editableTerms = values => values.map(term => ({ academicYear: term.academicYear, termSeason: term.termSeason,
  courses: term.courses.map(item => ({ course: String(item.course?._id ?? item.course), isExitExam: item.isExitExam === true })) }));

const planTabs = [['submitted', 'My submitted plans'], ['private', 'My Private Plans'], ['context', 'Student and Planning Context']];

export default function GraduationPlanBuilderPage() {
  const { user } = useAuth();
  const drafts = useResource(loadDrafts);
  const submitted = useResource(loadSubmitted);
  const navigate = useNavigate();
  const [query,setQuery] = useSearchParams();
  const studentId = query.get('student') || '';
  const draftId = query.get('draft') || '';
  const [activeTab, setActiveTab] = useState('context');
  const tabId = useId();
  const step = Math.max(1, Math.min(4, Number(query.get('step')) || 1));
  const setStep = value => { setQuery(previous => { const next = new URLSearchParams(previous); next.set('step', String(value)); return next; }); window.scrollTo({top:0,behavior:'instant'}); };
  const setStudentId = value => setQuery(value ? {student:value,step:'1'} : {step:'1'}, {replace:true});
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

  const planningStudentId = resource.data?.student.id;
  useEffect(() => {
    if (!planningStudentId) return;
    let controller;
    let generation = 0;
    function refresh() {
      if (document.hidden) return;
      controller?.abort();
      controller = new AbortController();
      const request = ++generation;
      getGraduationPlanContext(planningStudentId, controller.signal).then(data => {
        if (!controller.signal.aborted && request === generation) setResource(previous => previous.key === resourceKey ? { ...previous, data } : previous);
      }).catch(() => { /* Keep the loaded context and unsaved selections; submission always revalidates on the server. */ });
    }
    window.addEventListener('focus', refresh);
    window.addEventListener('workspace:refresh', refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => { generation++; controller?.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('workspace:refresh', refresh); };
  }, [planningStudentId, resourceKey]);

  const dirty = !!resource.data && (editing ? JSON.stringify(editableTerms(terms)) !== JSON.stringify(editableTerms(editing.termsPlan)) : terms.some(term => term.courses.length));
  const guard = useUnsavedChanges(dirty || busy, () => { setTerms(editing ? editableTerms(editing.termsPlan) : []); }, ({ currentLocation, nextLocation }) => {
    const current = new URLSearchParams(currentLocation.search), next = new URLSearchParams(nextLocation.search);
    return !busy && currentLocation.pathname === nextLocation.pathname && ['student','draft'].every(key => current.get(key) === next.get(key));
  });
  function selectStudent(value) { setStudentId(value); setEditing(null); setResource({ data: null, error: '' }); setTerms([]); setNotice(''); }
  function editPlan(plan) {
    setActiveTab('context');
    if (draftId === String(plan._id)) {
      setStep(1);
    } else {
      setResource({ data: null, error: '' }); setTerms([]); setEditing(null); setNotice('');
      setQuery({ draft: plan._id, student: String(plan.student?._id || plan.student?.id || ''), step:'1' });
    }
    requestAnimationFrame(() => document.getElementById(`${tabId}-step-heading`)?.focus());
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function changed(message) { setNotice(message); drafts.reload(); submitted.reload(); }
  async function save(requireComplete) {
    if (inFlight.current || !resource.data) return;
    inFlight.current = true; setBusy(true); setNotice(''); setResource(previous => ({ ...previous, error: '' }));
    try {
      const result = editing
        ? await updateGraduationDraft(editing._id, { termsPlan: editableTerms(terms), requireComplete, updatedAt: editing.updatedAt })
        : await createGraduationDraft({ studentId, termsPlan: editableTerms(terms), requireComplete });
      changed('Plan saved successfully.' + (result.complete ? ' The private draft is complete and ready to submit from My Private Plans.' : ` Unassigned courses: ${result.unassignedCourses.length}.`));
      flushSync(() => {
        setTerms([]); setEditing(null); setResource({ data: null, error: '' });
        setActiveTab('context'); setBusy(false);
      });
      setQuery({ step: '1' }, { replace: true });
      requestAnimationFrame(() => document.getElementById(`${tabId}-step-heading`)?.focus());
      window.scrollTo({ top: 0, behavior: 'instant' });
      return result;
    } catch (error) { setResource(previous => ({ ...previous, error: error.response?.data?.message || 'Could not save the plan.' })); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const placementIssues = resource.data ? planPlacementIssues(resource.data, terms) : [];
  const approvedExitExamCourses = resource.data?.remainingCourses.filter(course => course.exitExamApproved) || [];
  const planningTerm = resource.data?.terms[step - 2];
  async function requestExitExam() {
    if (busy || !resource.data) return;
    const selectedStudentId = resource.data.student.id || studentId;
    if (dirty && !(await save(false))) return;
    navigate(`/advisor/exit-exams?student=${encodeURIComponent(selectedStudentId)}`);
  }
  return <div className="advising-content graduation-builder">
    {notice && <p role="status" className="success-message plan-save-success">{notice}</p>}
    <div className="graduation-plan-tabs" role="tablist" aria-label="Graduation plan views" onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = planTabs.findIndex(([key]) => key === activeTab);
      const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? planTabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + planTabs.length) % planTabs.length;
      const next = planTabs[nextIndex][0];
      setActiveTab(next);
      document.getElementById(`${tabId}-${next}-tab`)?.focus();
    }}>
      {planTabs.map(([key, label]) => <button type="button" role="tab" key={key} id={`${tabId}-${key}-tab`} aria-controls={`${tabId}-${key}-panel`} aria-selected={activeTab === key} tabIndex={activeTab === key ? 0 : -1} onClick={() => setActiveTab(key)}>{label}</button>)}
    </div>
    <div className="graduation-plan-panel" role="tabpanel" id={`${tabId}-context-panel`} aria-labelledby={`${tabId}-context-tab`} hidden={activeTab !== 'context'}>
    <section className="plan-context graduation-plan-wizard" aria-label="Graduation plan steps">
      <h2 id={`${tabId}-step-heading`} tabIndex={-1}>{step === 1 ? '1. Select student' : `${step}. Select ${planningTerm ? `${planningTerm.termSeason} ` : ''}courses`}</h2>
      {step === 1 ? <>
        {(!draftId || resource.data) && <GraduationPlanStudentPicker key={draftId || 'new-plan'} initialSearch={draftId ? resource.data.student.fullName : ''} value={resource.data?.student.id || studentId} disabled={busy || !!draftId || !!editing} onSelect={student => guard.request(() => selectStudent(student._id))} />}
      </> : resource.data && <>
        <div className="plan-step-identity"><strong>{resource.data.student.fullName}</strong><span>ID {resource.data.student.studentId || 'Not recorded'}</span><span>{resource.data.student.major} · Semester {resource.data.student.currentSemester}</span><span>Advisor {user.fullName}</span></div>
        {editing?.coordinatorNote && <p>Coordinator feedback: {editing.coordinatorNote}</p>}
        <UnresolvedPlanExitExams context={resource.data} termsPlan={terms} />
        {planningTerm && <GraduationPlanSeasonStep key={`${planningTerm.academicYear}:${planningTerm.termSeason}`} context={resource.data} season={planningTerm.termSeason} termsPlan={terms} onChange={setTerms} disabled={busy} />}
        <ApprovedPlanExitExams courses={approvedExitExamCourses} />
        <details className="plan-step-rules"><summary>Planning rules</summary><p>{resource.data.notice}</p><p>Published offerings, prerequisite order and term credit-hour limits are checked again when saving. Unfinished plans can be saved privately.</p></details>
      </>}
      {(studentId || draftId) && !resource.data && !resource.error && <PortalState tone="loading" compact title="Loading remaining courses and planning limits" />}
      {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
      {!!placementIssues.length && <div className="form-error" role="alert"><p>Update the selected courses before saving:</p><ul>{placementIssues.map((issue,index) => <li key={index}>{issue}</li>)}</ul></div>}
      <footer className="plan-step-actions">
        {step > 1 && <button type="button" className="secondary" disabled={busy} onClick={() => setStep(step - 1)}>Back</button>}
        {step === 1 && (draftId || editing) && <button type="button" className="secondary" disabled={busy} onClick={() => guard.request(() => selectStudent(''))}>Choose another student</button>}
        {step > 1 && <button type="button" className="secondary" disabled={busy || !resource.data || !!placementIssues.length} onClick={requestExitExam}>Request exit exam</button>}
        {step < 4 ? <button type="button" className="primary" disabled={busy || !resource.data} onClick={() => setStep(step + 1)}>Next</button> : <>
          <button type="button" className="primary" disabled={busy || !resource.data || !!placementIssues.length} onClick={() => save(false)}>{busy ? 'Saving...' : 'Save'}</button>
        </>}
      </footer>
    </section>
    </div>
    <div className="graduation-plan-panel" role="tabpanel" id={`${tabId}-private-panel`} aria-labelledby={`${tabId}-private-tab`} hidden={activeTab !== 'private'}>
    <section className="private-plans-section">
      {drafts.loading && <PortalState tone="loading" compact title="Loading drafts" />}
      {drafts.error && <p role="alert" className="form-error">{drafts.error}</p>}
      {drafts.data?.plans.length === 0 && <PortalState title="No private drafts" description="Open Student and Planning Context to begin a private graduation plan." />}
      {!!drafts.data?.plans.length && <div className="table-scroll"><table className="submitted-plans-table private-plans-table">
        <caption className="sr-only">Your private graduation plans</caption>
        <thead><tr><th scope="col">Student</th><th scope="col">Last updated</th><th scope="col">Course assignments</th><th scope="col">Coordinator feedback</th><th scope="col" className="private-plan-actions-heading">Actions</th></tr></thead>
        <tbody>{drafts.data.plans.map(plan => <tr key={plan._id}>
          <td><strong>{plan.student?.fullName || 'Student unavailable'}</strong><span className="cell-subtitle">{plan.student?.studentId || 'ID not recorded'}</span><StatusBadge>Private Draft</StatusBadge></td>
          <td>{formatDateTime(plan.updatedAt)}</td>
          <td>{plan.termsPlan.reduce((sum, term) => sum + term.courses.length, 0)}</td>
          <td>{plan.coordinatorNote || 'No feedback yet'}</td>
          <td><div className="private-plan-actions">
            <button type="button" className="secondary" disabled={busy} aria-label={`Edit plan for ${plan.student?.fullName || 'student'}`} onClick={() => guard.request(() => editPlan(plan))}>Edit</button>
            <button type="button" className="danger" disabled={busy || draftId === plan._id} aria-label={`Delete plan for ${plan.student?.fullName || 'student'}`} onClick={() => setDeleting(plan)}>Delete</button>
            {draftId !== plan._id && <SubmitPlanButton plan={plan} disabled={busy} onSuccess={() => { changed('Plan submitted. It is read-only while awaiting the coordinator decision.'); setActiveTab('submitted'); }} />}
          </div></td>
        </tr>)}</tbody>
      </table></div>}
    </section>
    </div>
    <div className="graduation-plan-panel" role="tabpanel" id={`${tabId}-submitted-panel`} aria-labelledby={`${tabId}-submitted-tab`} hidden={activeTab !== 'submitted'}>
      <SubmittedGraduationPlans resource={submitted} hideHeading />
    </div>
    <UnsavedChangesDialog guard={guard} busy={busy} onReview={resource.data ? () => save(false) : undefined} />
    {deleting && <DeleteGradPlanDialog plan={deleting} onClose={() => setDeleting(null)} onSuccess={() => changed('Private draft deleted.')} />}
  </div>;
}
