import RefreshButton from '../../components/layout/RefreshButton';
import PortalSelect from '../../components/common/PortalSelect';
import { flushSync } from 'react-dom';
import { useUnsavedChanges } from '../../components/layout/useUnsavedChanges';
import UnsavedChangesDialog from '../../components/layout/UnsavedChangesDialog';
import PortalState from '../../components/layout/PortalState';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useResource } from '../../components/admin/adminHooks';
import PlanTermAssignmentGrid from '../../components/advisor/PlanTermAssignmentGrid';
import EditGradPlanModal from '../../components/advisor/EditGradPlanModal';
import DeleteGradPlanDialog from '../../components/advisor/DeleteGradPlanDialog';
import SavePrivateDraftButton from '../../components/advisor/SavePrivateDraftButton';
import SubmitPlanButton from '../../components/advisor/SubmitPlanButton';
import RequestExitExamModal from './RequestExitExamModal';
import { getAdvisorStudents } from '../../api/advisorStudentDirectoryApi';
import { createGraduationDraft, getGraduationPlanContext, listGraduationDrafts } from '../../api/graduationPlanApi';
import '../../components/advising/advising.css';

const loadDrafts = (_query, signal) => listGraduationDrafts(signal);

export default function GraduationPlanBuilderPage() {
  const drafts = useResource(loadDrafts);
  const [search, setSearch] = useState(''), [submittedSearch, setSubmittedSearch] = useState('');
  const [searchRevision, setSearchRevision] = useState(0);
  const [contextRevision, setContextRevision] = useState(0), [examStudent, setExamStudent] = useState('');
  const [students, setStudents] = useState({ items: [], loading: true, error: '' });
  const [query,setQuery] = useSearchParams();
  const studentId = query.get('student') || '';
  const setStudentId = value => setQuery(value ? {student:value} : {}, {replace:true});
  const [resource, setResource] = useState({ data: null, error: '' });
  const [terms, setTerms] = useState([]), [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(''), [editing, setEditing] = useState(null), [deleting, setDeleting] = useState(null);
  const [editDirty,setEditDirty] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    let active = true;
    getAdvisorStudents({ search: submittedSearch, limit: 100 }).then(response => {
      if (active) setStudents({ items: response.data.items || [], loading: false, error: '' });
    }).catch(error => { if (active) setStudents({ items: [], loading: false, error: error.response?.data?.message || 'Could not load students.' }); });
    return () => { active = false; };
  }, [submittedSearch, searchRevision]);
  useEffect(() => {
    if (!studentId) return;
    const controller = new AbortController();
    getGraduationPlanContext(studentId, controller.signal).then(data => {
      if (!controller.signal.aborted) setResource({ data, error: '' });
    }).catch(error => { if (!controller.signal.aborted) setResource({ data: null, error: error.response?.data?.message || 'Could not load planning information.' }); });
    return () => controller.abort();
  }, [studentId, contextRevision]);

  const guard = useUnsavedChanges(terms.some(term => term.courses.length) || editDirty || busy, () => { setTerms([]); setEditing(null); setEditDirty(false); });
  function selectStudent(value) { setStudentId(value); setResource({ data: null, error: '' }); setTerms([]); setNotice(''); }
  function changed(message) { setNotice(message); drafts.reload(); }
  async function save(requireComplete) {
    if (inFlight.current || !resource.data) return;
    inFlight.current = true; setBusy(true); setNotice(''); setResource(previous => ({ ...previous, error: '' }));
    try {
      const result = await createGraduationDraft({ studentId, termsPlan: terms, requireComplete });
      changed(result.complete ? 'Complete plan saved as a private draft. It has not been submitted.'
        : `Private draft saved. ${result.unassignedCourses.length} courses remain unassigned.`);
      // Clear the in-flight guard before our own successful navigation.
      flushSync(() => { setTerms([]); setResource({data:null,error:''}); setBusy(false); });
      setStudentId('');
    } catch (error) { setResource(previous => ({ ...previous, error: error.response?.data?.message || 'Could not save the plan.' })); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <div className="advising-content graduation-builder">
    <div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Graduation plan builder</h1>
      <p>Create a plan for the next Winter, Spring and Summer terms. Drafts are private to your advisor account.</p></div>
      <Link className="secondary" to="/advisor/graduation-plans">Submitted plans and decisions</Link></div>
    {notice && <p role="status" className="info-strip">{notice}</p>}
    <section className="plan-context"><h2>Student & planning context</h2>
      <form onSubmit={event => { event.preventDefault(); setStudents(previous => ({ ...previous, loading: true }));
        setSearchRevision(value => value + 1);
        setSubmittedSearch(search.trim()); }} className="actions">
        <label>Find an advising student<input value={search} maxLength={120} onChange={event => setSearch(event.target.value)} placeholder="Search by name, email or student ID" disabled={busy} /></label>
        <button type="submit" className="secondary" disabled={busy || students.loading}>Search</button>
      </form>
      {students.loading && <p role="status">Loading students...</p>}
      {students.error && <p role="alert" className="form-error">{students.error}</p>}
      <label>Student<PortalSelect label="Student" value={studentId} disabled={busy || students.loading} onChange={event => { const value = event.target.value; guard.request(() => selectStudent(value)); }}>
        <option value="">Select an advising student</option>{students.items.map(student => <option key={student._id} value={student._id}>{student.fullName} ({student.studentId || student.email})</option>)}
      </PortalSelect></label>
      <p className="muted">Up to 100 matching students. Search to narrow the list; private drafts remain advisor-only.</p>
      {studentId && !resource.data && !resource.error && <p role="status">Loading remaining courses and planning limits...</p>}
      {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
      {resource.data && <><div className="portal-form-actions"><SavePrivateDraftButton busy={busy} onSave={save} />
        <button type="button" className="secondary" disabled={busy} onClick={() => setExamStudent(studentId)}>Exit-exam eligibility and requests</button></div>
        <PlanTermAssignmentGrid context={resource.data} termsPlan={terms} onChange={setTerms} disabled={busy} /></>}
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
        <div className="actions"><button type="button" className="secondary" onClick={() => guard.request(() => setEditing(plan))}>Edit</button>
          <button type="button" className="danger" onClick={() => setDeleting(plan)}>Delete</button>
          <button type="button" className="secondary" onClick={() => setExamStudent(plan.student?._id)}>Exit-exam requests</button>
          <SubmitPlanButton plan={plan} onSuccess={() => changed('Plan submitted. It is read-only while awaiting the coordinator decision.')} /></div>
      </article>)}
    </section>
    <UnsavedChangesDialog guard={guard} busy={busy} onReview={resource.data ? () => save(false) : undefined} />
    {editing && <EditGradPlanModal plan={editing} onDirtyChange={setEditDirty} onClose={() => { setEditing(null); setEditDirty(false); }} onSuccess={() => changed('Private draft updated.')} />}
    {deleting && <DeleteGradPlanDialog plan={deleting} onClose={() => setDeleting(null)} onSuccess={() => changed('Private draft deleted.')} />}
    {examStudent && <RequestExitExamModal studentId={examStudent} onClose={() => { setExamStudent(''); setContextRevision(value => value + 1); }}
      onSuccess={() => changed('Exit-exam request submitted for coordinator review.')} />}
  </div>;
}
