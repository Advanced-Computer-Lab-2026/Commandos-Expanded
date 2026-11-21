import GraduationStudentSelect from '../../components/advisor/GraduationStudentSelect';
import { flushSync } from 'react-dom';
import { useUnsavedChanges } from '../../components/layout/useUnsavedChanges';
import UnsavedChangesDialog from '../../components/layout/UnsavedChangesDialog';
import PortalState from '../../components/layout/PortalState';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useResource } from '../../components/admin/adminHooks';
import PlanTermAssignmentGrid from '../../components/advisor/PlanTermAssignmentGrid';
import DeleteGradPlanDialog from '../../components/advisor/DeleteGradPlanDialog';
import SavePrivateDraftButton from '../../components/advisor/SavePrivateDraftButton';
import SubmitPlanButton from '../../components/advisor/SubmitPlanButton';
import SubmittedGraduationPlans from '../../components/advisor/SubmittedGraduationPlans';
import { createGraduationDraft, getGraduationDraft, getGraduationPlanContext, listGraduationDrafts, updateGraduationDraft } from '../../api/graduationPlanApi';
import { getMySubmittedPlans } from '../../api/gradPlanGovernanceApi';
import '../../components/advising/advising.css';
import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import MultiFilterSelect from '../../components/common/MultiFilterSelect';
import StudentRecordSections from '../../components/coordinator/StudentRecordSections';
import TableDetailRow from '../../components/layout/TableDetailRow';
import Modal from '../../components/admin/Modal';

const loadDrafts = (_query, signal) => listGraduationDrafts(signal);
const loadSubmitted = (_query, signal) => getMySubmittedPlans(signal).then(data => ({ plans: data.plans.filter(plan => plan.status !== 'Private Draft' || plan.submittedAt || plan.coordinatorDecision || plan.decisionHistory?.length) }));
const editableTerms = values => values.map(term => ({ academicYear: term.academicYear, termSeason: term.termSeason,
  courses: term.courses.map(item => ({ course: String(item.course?._id ?? item.course), isExitExam: item.isExitExam === true })) }));

export default function GraduationPlanBuilderPage() {
  const [planSearch, setPlanSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [planStatuses, setPlanStatuses] = useState([]);
  const [assigningTerms, setAssigningTerms] = useState(false);
  const drafts = useResource(loadDrafts);
  const submitted = useResource(loadSubmitted);
  const [chosenStudent, setChosenStudent] = useState(null);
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
  function changed(message) { setNotice(message); drafts.reload(); submitted.reload(); }
  async function save(requireComplete) {
    if (inFlight.current || !resource.data) return;
    inFlight.current = true; setBusy(true); setNotice(''); setResource(previous => ({ ...previous, error: '' }));
    try {
      const result = editing
        ? await updateGraduationDraft(editing._id, { termsPlan: editableTerms(terms), requireComplete, updatedAt: editing.updatedAt })
        : await createGraduationDraft({ studentId, termsPlan: editableTerms(terms), requireComplete });
      changed(result.complete ? 'Complete plan saved as a private draft. It has not been submitted.'
        : `Private draft saved. ${result.unassignedCourses.length} courses remain unassigned.`);
      setAssigningTerms(false);
      // Clear the in-flight guard before our own successful navigation.
      flushSync(() => { setTerms([]); setEditing(null); setResource({data:null,error:''}); setBusy(false); });
      setStudentId('');
    } catch (error) { setResource(previous => ({ ...previous, error: error.response?.data?.message || 'Could not save the plan.' })); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const matches = plan => (!planStatuses.length || planStatuses.includes(plan.status || 'Private Draft')) && [plan.student?.fullName, plan.student?.studentId, plan.student?.email].some(value => String(value || '').toLowerCase().includes(appliedSearch.toLowerCase()));
  const privatePlans = (drafts.data?.plans || []).filter(matches);
  const submittedResource = { ...submitted, data: submitted.data ? { ...submitted.data, plans: submitted.data.plans.filter(matches) } : null };
  return <div className="advising-content graduation-builder student-record-page">
    <div className="page-heading"><div><h1 tabIndex={-1}>{draftId ? 'Edit graduation plan' : 'Graduation plan builder'}</h1>
      <p>Create a plan for the next Winter, Spring and Summer terms. Drafts are private to your advisor account.</p></div>
      </div>
    {notice && <p role="status" className="info-strip">{notice}</p>}
    <SearchAndFilterBar filterCount={planStatuses.length ? 1 : 0} onClear={() => { setPlanSearch(''); setAppliedSearch(''); setPlanStatuses([]); }} search={<ToolbarSearch value={planSearch} onChange={setPlanSearch} onSearch={setAppliedSearch} label="Search graduation plans" placeholder="Search plans by student name, ID or email" />}>
      <MultiFilterSelect label="Plan status" value={planStatuses} onChange={setPlanStatuses} options={['Private Draft', 'Submitted', 'Accepted', 'Rejected'].map(value => ({ value, label: value }))} />
    </SearchAndFilterBar>
    <StudentRecordSections label="Graduation plan workspace" key={resourceKey} sections={[
      { id: 'builder', label: 'Build a plan', content:
    <section className="plan-context"><h2>Student & planning context</h2>
      <GraduationStudentSelect value={resource.data?.student.id || studentId} student={resource.data?.student || (chosenStudent?._id === studentId ? chosenStudent : null)} disabled={busy || !!draftId}
        onChange={student => guard.request(() => { setChosenStudent(student); selectStudent(student?._id || ''); })} />
      <p className="muted">{draftId ? 'Editing this student’s saved private draft.' : 'Search by name, student ID or email, then select a student.'}</p>
      {draftId && <button type="button" className="secondary" disabled={busy} onClick={() => guard.request(() => selectStudent(''))}>Cancel editing</button>}
      {(studentId || draftId) && !resource.data && !resource.error && <p role="status">Loading remaining courses and planning limits...</p>}
      {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
      {resource.data && <><div className="portal-form-actions"><button type="button" className="primary" disabled={busy} onClick={() => setAssigningTerms(true)}>Edit term assignments</button></div>
        {editing?.coordinatorNote && <p>Coordinator feedback: {editing.coordinatorNote}</p>}
        {assigningTerms && <Modal variant="workspace" title="Graduation term assignments" subtitle={resource.data.student.fullName} busy={busy} onClose={() => setAssigningTerms(false)} footer={<SavePrivateDraftButton busy={busy} onSave={save} />}><div className="planner-modal-body"><PlanTermAssignmentGrid key={draftId || studentId} context={resource.data} termsPlan={terms} onChange={setTerms} disabled={busy} />{resource.error && <p role="alert" className="form-error">{resource.error}</p>}</div></Modal>}</>}
    </section> },
    { id: 'drafts', label: 'Private drafts', content:
    <section className="private-plans-section"><h2>My private drafts</h2>

      {drafts.loading && <p role="status">Loading drafts...</p>}
      {drafts.error && <PortalState tone="error" title="Drafts could not be loaded" description={drafts.error} actionLabel="Retry" onAction={drafts.reload} />}
      {!drafts.loading && !drafts.error && !privatePlans.length && <PortalState title="No matching private drafts" description="Clear the filters or select a student in Build a plan." />}
      {!!privatePlans.length && <div className="table-scroll"><table><thead><tr><th>Student</th><th>Assignments</th><th>Coordinator feedback</th><th>Actions</th></tr></thead><tbody>{privatePlans.map(plan => <TableDetailRow key={plan._id} disabled={busy} onOpen={() => guard.request(() => editPlan(plan))}>
        <td><strong>{plan.student?.fullName || 'Student unavailable'}</strong><small>{plan.student?.studentId}</small></td>
        <td>{plan.termsPlan.reduce((sum, term) => sum + term.courses.length, 0)} courses</td>
        <td>{plan.coordinatorNote || 'No feedback yet'}</td>
        <td><div className="actions">
          <button type="button" className="danger" disabled={busy || draftId === plan._id} onClick={() => setDeleting(plan)}>Delete</button>
          {draftId !== plan._id && <SubmitPlanButton plan={plan} onSuccess={() => changed('Plan submitted. It is read-only while awaiting the coordinator decision.')} />}</div></td>
      </TableDetailRow>)}</tbody></table></div>}
    </section> },
    { id: 'submitted', label: 'Submitted plans', content: <SubmittedGraduationPlans resource={submittedResource} /> },
    ]} />
    <UnsavedChangesDialog guard={guard} busy={busy} onReview={resource.data ? () => save(false) : undefined} />
    {deleting && <DeleteGradPlanDialog plan={deleting} onClose={() => setDeleting(null)} onSuccess={() => changed('Private draft deleted.')} />}
  </div>;
}
