import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import ResourceState from '../admin/ResourceState';
import Modal from '../admin/Modal';
import TimetableGrid from '../schedule/TimetableGrid';
import StudentPreferencesPanel from '../advising/StudentPreferencesPanel';
import MandatoryCoursesPanel from '../advising/MandatoryCoursesPanel';
import { getBachelorProjectContext, createOpenDraft, addBachelorProjectToDraft, getDraftCourseSelection, addDraftCourses, requestMandatoryRemoval, getMandatoryRemovalRequests, reviewMandatoryRemoval } from '../../api/bachelorProjectApi';
import { errorMessage } from '../../api/errorMessage';

function useBachelorProject(studentId) {
  const [state, setState] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState('');
  const generation = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    const lifecycle = { active: true, version: 1 };
    generation.current = lifecycle;
    const version = lifecycle.version;
    getBachelorProjectContext(studentId, controller.signal).then(data => {
      if (!controller.signal.aborted && lifecycle.active && lifecycle.version === version) setState({ studentId, data });
    }).catch(failure => {
      if (!controller.signal.aborted && lifecycle.active && lifecycle.version === version) setState({ studentId, error: errorMessage(failure, 'Could not load the draft schedule.') });
    });
    return () => { controller.abort(); lifecycle.active = false; };
  }, [studentId, reloadKey]);
  async function run(action, options = {}) {
    if (busy) return null;
    const lifecycle = generation.current;
    if (!lifecycle?.active) return null;
    const version = ++lifecycle.version;
    setBusy(true); setMutationError('');
    try {
      const data = await action();
      if (!lifecycle.active || lifecycle.version !== version) return null;
      setState({ studentId, data });
      return data;
    } catch (failure) {
      if (lifecycle.active && lifecycle.version === version) {
        setMutationError(errorMessage(failure, 'Could not save this change.'));
        try {
          const data = await (options.recover ? options.recover() : getBachelorProjectContext(studentId));
          if (lifecycle.active && lifecycle.version === version) setState({ studentId, data });
        } catch { /* Keep the mutation error and the last valid view. */ }
      }
      return null;
    } finally { setBusy(false); }
  }
  const current = state?.studentId === studentId ? state : null;
  return { data: current?.data, loadError: current?.error, busy, error: mutationError, run,
    reload: () => { setMutationError(''); setReloadKey(key => key + 1); } };
}

// Selection lives on the student details page; the separate draft displays the timetable and preferences.
export default function BachelorProjectSelectModal({ studentId, onDraftChanged }) {
  const resource = useBachelorProject(studentId);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [pickingCourses, setPickingCourses] = useState(false);
  const [notice, setNotice] = useState('');
  const data = resource.data;
  if (!data) return <ResourceState loading={!resource.loadError} error={resource.loadError} retry={resource.reload} />;
  const registered = data.schedule?.selectedCourses.some(row => row.isBachelorProject);
  const editable = !data.schedule || ['Draft', 'Reopened'].includes(data.schedule.status);
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  async function createDraft() {
    const result = await resource.run(() => createOpenDraft(studentId));
    if (!result) return;
    onDraftChanged?.();
    navigate(base + '/students/' + studentId + '/draft', { state: { returnTo: location.pathname } });
  }
  async function openCourses() {
    const result = await resource.run(async () => {
      if (!data.schedule) await createOpenDraft(studentId);
      return getDraftCourseSelection(studentId);
    });
    if (result) setPickingCourses(true);
  }
  async function saveCourses(courseIds, phase) {
    const result = await resource.run(() => addDraftCourses(studentId, data.schedule.version, phase, courseIds), { recover: () => getDraftCourseSelection(studentId) });
    if (result) { setNotice('Selected courses added to registered courses.'); onDraftChanged?.(); }
    return result;
  }
  async function addProject() {
    setNotice('');
    const result = await resource.run(async () => {
      const current = data.schedule ? data : await createOpenDraft(studentId);
      return addBachelorProjectToDraft(studentId, current.schedule.version);
    });
    if (result) { setNotice('Bachelor Project added to registered courses.'); onDraftChanged?.(); }
  }
  async function submitRemoval(body) {
    const result = await resource.run(async () => {
      const current = data.schedule ? data : await createOpenDraft(studentId);
      return requestMandatoryRemoval(studentId, { ...body, expectedVersion: current.schedule.version });
    });
    if (result) onDraftChanged?.();
    return result;
  }
  return <section className="data-card" aria-label="Draft schedule setup" style={{ padding: 24, marginTop: 24, marginBottom: 24 }}>
    <h2>Schedule course selection</h2>
    <p>Select failed/unattended courses and register an eligible Bachelor Project here before opening the draft timetable.</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16 }}>
      <button type="button" className="secondary" disabled={resource.busy || !data.availability.allowed || !editable} onClick={openCourses}>Select failed/unattended courses</button>
      <button type="button" className="primary" disabled={resource.busy || !data.projectRegistration?.allowed} onClick={addProject}>{registered ? 'Bachelor Project Added' : 'Add Bachelor Project'}</button>
      <button type="button" className="secondary" disabled={resource.busy || !data.availability.allowed || !editable} onClick={createDraft}>
        {data.schedule ? 'Open Draft Schedule' : 'Create a New Draft Schedule'}
      </button>
    </div>
    {data.term && <p className="muted">Current draft term: {data.term.name} ({data.term.season}). Bachelor Project limit: two core courses and two humanities.</p>}
    {data.selection.season && <p className="muted">Recorded Bachelor Project season: {data.selection.season}.</p>}
    {data.projectRegistration?.reason && <p role="status">{data.projectRegistration.reason}</p>}
    {data.courseSelection && <CreditHoursSummary budget={data.courseSelection.budget} consumed={data.courseSelection.budget.consumedHours} />}
    {data.schedule?.selectedCourses.length > 0 && <div className="table-scroll"><table><thead><tr><th>Registered course</th><th>Name</th><th>Credit hours</th></tr></thead><tbody>{data.schedule.selectedCourses.map(row => <tr key={row.id}><td>{row.isBachelorProject ? 'Project' : row.courseCode}</td><td>{row.courseName}</td><td>{row.isBachelorProject ? '—' : row.creditHours}</td></tr>)}</tbody></table></div>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    {!data.availability.allowed && <p role="status">{data.availability.reason}</p>}
    {!editable && <p>This schedule is {data.schedule.status}. Reopen it through the schedule workflow before editing.</p>}
    {pickingCourses && data.courseSelection && <DraftCoursePicker data={data} busy={resource.busy} error={resource.error} onClose={() => setPickingCourses(false)} onSave={saveCourses} />}
    {user.role === 'Advisor' && data.courseSelection && <MandatoryRemovalForm data={data} busy={resource.busy} error={resource.error} onSubmit={submitRemoval} />}
    <div style={{ marginTop: 24, paddingTop: 24, borderTop: '1px solid var(--border)' }}>
      <MandatoryCoursesPanel studentId={studentId} termId={data.term?.id} />
    </div>
  </section>;

}

export function AdvisingDraftSchedulePage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const resource = useBachelorProject(studentId);
  const data = resource.data;
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const defaultReturn = base + (user.role === 'Advisor' ? '/advising-students/' : '/students/') + studentId;
  const allowedReturns = [base + '/students/' + studentId, base + '/advising-students/' + studentId];
  const returnTo = allowedReturns.includes(location.state?.returnTo) ? location.state.returnTo : defaultReturn;
  const back = <Link className="secondary" to={returnTo}>Back to student details</Link>;
  if (!data) return <div className="page-container" style={{ padding: 24 }}>{back}<ResourceState loading={!resource.loadError} error={resource.loadError} retry={resource.reload} /></div>;
  if (!data.schedule) return <div className="page-container" style={{ padding: 24 }}>{back}<div className="resource-state">No draft exists for the current term. Create one from the student details page.</div></div>;
  const schedule = data.schedule;
  const registered = schedule.selectedCourses.some(row => row.isBachelorProject);
  const editable = ['Draft', 'Reopened'].includes(schedule.status);
  const courseBudget = data.courseSelection?.budget || {
    baseAllowance: schedule.allowedCreditHours,
    approvedExtraHours: Math.max(0, schedule.totalRegisteredHours + (schedule.remainingCreditHours || 0) - schedule.allowedCreditHours),
    allowedHours: Math.max(schedule.allowedCreditHours, schedule.totalRegisteredHours + (schedule.remainingCreditHours || 0)),
    consumedHours: schedule.totalRegisteredHours,
  };
  return <div className="page-container" style={{ padding: 24 }}>
    <div className="page-heading">
      {back}
      <div><h1>Student Academic Schedule</h1><p>{data.student.fullName} · {data.term.name} · {schedule.status}</p></div>
      <button type="button" className="secondary" disabled={resource.busy} onClick={resource.reload}>Refresh schedule</button>
    </div>
    <TimetableGrid slots={schedule.assignedSlots || []} showCourseName showDaysOff={['Processed', 'Ready for Student Review'].includes(schedule.status)} />
    <section className="data-card" aria-label="Draft registered courses" style={{ padding: 24, marginTop: 24, marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <h2>Registered courses</h2>
        <Link className="secondary" to={returnTo}>Select courses on student details</Link>
      </div>
      <CreditHoursSummary budget={courseBudget} consumed={courseBudget.consumedHours} />
      {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
      {schedule.selectedCourses.length ? <div className="table-scroll"><table>
        <thead><tr><th>Course</th><th>Name</th><th>Credit hours</th><th>Project season</th></tr></thead>
        <tbody>{schedule.selectedCourses.map(row => <tr key={row.id}>
          <td>{row.isBachelorProject ? 'Project' : row.courseCode}</td><td>{row.courseName}</td>
          <td>{row.isBachelorProject ? '—' : row.creditHours}</td><td>{row.bachelorSeason || '—'}</td>
        </tr>)}</tbody>
      </table></div> : <p>No courses have been added to this draft.</p>}
      {registered && <p className="muted">The bachelor project has no weekly lecture, tutorial or lab slots.</p>}
      {!data.availability.allowed && <p role="status">{data.availability.reason}</p>}
      {!editable && <p>This schedule is read-only until reopened.</p>}
    </section>
    <StudentPreferencesPanel key={studentId + ':' + data.term.id} studentId={studentId} termId={data.term.id} />
  </div>;
}

function CreditHoursSummary({ budget, consumed }) {
  const remaining = Math.max(0, Math.round((budget.allowedHours - consumed) * 1e6) / 1e6);
  return <div aria-label="Credit hours" style={{ margin: '16px 0' }}>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
      {[['Total allowance', budget.allowedHours], ['Consumed', consumed], ['Remaining', remaining]].map(([label, value]) =>
        <div key={label} className="data-card" style={{ padding: 12 }}><small>{label}</small><div style={{ fontSize: 24, fontWeight: 600 }} aria-label={(label === 'Total allowance' ? 'Allowed' : label) + ' credit hours'}>{value}</div></div>)}
    </div>
    {budget.approvedExtraHours > 0 && <p className="muted">Allowance: {budget.baseAllowance} hours + {budget.approvedExtraHours} approved extra hours.</p>}
    {consumed > budget.allowedHours && <p className="form-error" role="alert">This draft exceeds its current credit-hour allowance.</p>}
  </div>;
}

function DraftCoursePicker({ data, busy, error, onClose, onSave }) {
  const options = data.courseSelection;
  const [chosen, setChosen] = useState([]);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const candidates = options.mandatoryItems;
  const pending = candidates.filter(row => chosen.includes(row.id) && !row.selected && row.eligible);
  const pendingHours = pending.reduce((sum, row) => sum + row.creditHours, 0);
  const consumed = Math.round((options.budget.consumedHours + pendingHours) * 1e6) / 1e6;
  const approvedCoverage = options.registeredApprovedCoverage + pending.reduce((sum, row) => sum + Math.min(row.creditHours, row.approvedExtraHours || 0), 0);
  const remainingMandatory = options.mandatoryItems.filter(row => !row.selected).length;
  function disabledReason(row) {
    if (!row.eligible) return row.unavailableReason;
    if (row.selected || chosen.includes(row.id)) return null;
    const total = consumed + row.creditHours;
    if (total > options.budget.allowedHours + 1e-8) return 'Not enough remaining credit hours.';
    const coverage = approvedCoverage + Math.min(row.creditHours, row.approvedExtraHours || 0);
    if (total - options.budget.baseAllowance > coverage + 1e-8) return 'Extra hours must be approved and activated for these courses.';
    if (options.hasBachelorProject) {
      if ((row.approvedExtraHours || 0) < row.creditHours) return 'Accompanying courses need approved and settled extra hours.';
      const counts = { ...options.bachelorCounts };
      for (const selected of [...pending, row]) counts[selected.bachelorKind || 'unsupported']++;
      if (counts.unsupported || counts.core > 2 || counts.humanities > 2 || counts.core + counts.humanities > 4) return 'Bachelor project limit: two core courses and two humanities.';
    }
    return null;
  }
  async function save(event) {
    event.preventDefault();
    if (!pending.length || busy) return;
    const result = await onSave(pending.map(row => row.id), 'mandatory');
    if (!result) return;
    setChosen([]); setMessage(pending.length + ' course(s) added to registered courses.');
  }
  const filtered = candidates.filter(row => (row.code + ' ' + row.name).toLowerCase().includes(search.toLowerCase().trim()));
  return <Modal title="Select failed and unattended courses" subtitle="Register mandatory courses for this draft schedule." onClose={onClose} busy={busy}>
    <form className="modal-body" style={{ padding: 24 }} onSubmit={save}>
      <CreditHoursSummary budget={options.budget} consumed={consumed} />
      <h3>Failed and unattended courses</h3>
      {!options.mandatoryComplete && <p>{remainingMandatory} mandatory course(s) still need to be registered. Other courses remain locked unless an approved removal applies.</p>}
      {options.removedMandatoryCount > 0 && <p className="muted">{options.removedMandatoryCount} course(s) excluded because removal was approved for this term.</p>}
      {options.budget.remainingHours === 0 && <p>No credit hours remain. Additional courses require approved, activated extra hours.</p>}
      <label>Search courses<input type="search" value={search} disabled={busy} onChange={event => setSearch(event.target.value)} placeholder="Course code or name" /></label>
      {!filtered.length ? <p>No failed or unattended courses match this search or require registration.</p> :
        <div className="table-scroll" style={{ maxHeight: 340, overflowY: 'auto', marginTop: 16 }}><table>
          <thead><tr><th><span className="sr-only">Select</span></th><th>Course</th><th>Name</th><th>Hours</th><th>Status</th></tr></thead>
          <tbody>{filtered.map(row => {
            const checked = row.selected || chosen.includes(row.id);
            const reason = disabledReason(row);
            return <tr key={row.id}>
              <td><input type="checkbox" aria-label={'Select ' + row.code} checked={checked}
                disabled={busy || row.selected || !row.eligible || (!checked && Boolean(reason))}
                onChange={event => setChosen(current => event.target.checked ? [...current, row.id] : current.filter(id => id !== row.id))} /></td>
              <td><strong>{row.code}</strong></td><td>{row.name}</td><td>{row.creditHours ?? 'Unavailable'}</td>
              <td>{row.selected ? 'Registered' : reason || (row.reasons.length ? row.reasons.join(', ') : 'Eligible')}</td>
            </tr>;
          })}</tbody>
        </table></div>}
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 12, marginTop: 20 }}>
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>Close</button>
        <button type="submit" className="primary" disabled={busy || !pending.length || consumed > options.budget.allowedHours}>
          {busy ? 'Saving…' : 'Add selected mandatory courses'}
        </button>
      </div>
      <p className="muted">Hours update as you select courses. Saving registers the courses; lecture, tutorial and lab slots are assigned separately.</p>
    </form>
  </Modal>;
}


function MandatoryRemovalForm({ data, busy, error, onSubmit }) {
  const [courseId, setCourseId] = useState('');
  const [category, setCategory] = useState('Makeup Eligibility');
  const [attempt, setAttempt] = useState('First Makeup');
  const [details, setDetails] = useState('');
  const [message, setMessage] = useState('');
  const requests = data.courseSelection.removalRequests || [];
  const candidates = data.courseSelection.mandatoryItems.filter(c => /^[a-f0-9]{24}$/i.test(c.id)
    && !requests.some(r => r.courseId === c.id && ['Pending', 'Approved'].includes(r.status)));
  const editable = data.availability.allowed && (!data.schedule || ['Draft', 'Reopened'].includes(data.schedule.status));
  async function submit(event) {
    event.preventDefault(); setMessage('');
    const result = await onSubmit({ courseId, reasonCategory: category, reasonDetails: details,
      ...(category === 'Makeup Eligibility' ? { makeupAttempt: attempt } : {}) });
    if (result) { setCourseId(''); setDetails(''); setMessage('Removal request sent to the coordinator. The course remains mandatory until approved.'); }
  }
  return <section className="data-card" style={{ padding: 24, marginBottom: 24 }} aria-label="Mandatory course removal">
    <h2>Request mandatory course removal</h2>
    <p>Request removal of a failed or unattended course. Pending and rejected requests do not remove the course or free its credit hours.</p>
    {candidates.length ? <form onSubmit={submit}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 16 }}>
        <label>Mandatory course<select aria-label="Mandatory course" required value={courseId} disabled={busy || !editable} onChange={e => setCourseId(e.target.value)}>
          <option value="">Select a failed or unattended course</option>{candidates.map(c => <option key={c.id} value={c.id}>{c.code} — {c.name} ({c.reasons.join(', ')})</option>)}
        </select></label>
        <label>Removal reason<select aria-label="Removal reason" value={category} disabled={busy || !editable} onChange={e => setCategory(e.target.value)}>
          <option>Makeup Eligibility</option><option>Deferral (&gt;157 hours)</option><option>Restricted Course Pair</option>
        </select></label>
        {category === 'Makeup Eligibility' && <label>Makeup attempt<select aria-label="Makeup attempt" value={attempt} disabled={busy || !editable} onChange={e => setAttempt(e.target.value)}><option>First Makeup</option><option>Second Makeup</option></select></label>}
      </div>
      {category === 'Makeup Eligibility' && <p className="muted">First makeup is available to all students. Second makeup requires one or two failed courses.</p>}
      {category === 'Deferral (>157 hours)' && <p className="muted">Deferral requires more than 157 completed credit hours.</p>}
      <label>Reason details<textarea aria-label="Reason details" required maxLength={2000} rows={3} value={details} disabled={busy || !editable} onChange={e => setDetails(e.target.value)} placeholder={category === 'Restricted Course Pair' ? 'Identify the restricted CS, Math or Physics pair and explain why deferral is needed.' : 'Explain why this mandatory designation should be removed.'} /></label>
      <button type="submit" className="primary" disabled={busy || !editable || !courseId || !details.trim()}>Send removal request</button>
    </form> : <p>No mandatory courses are available for a new request. Existing pending or approved requests are listed below.</p>}
    {message && <p role="status" className="success-message">{message}</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {requests.length > 0 && <div className="table-scroll" style={{ marginTop: 20 }}><table><thead><tr><th>Course</th><th>Reason</th><th>Status</th><th>Coordinator response</th></tr></thead><tbody>{requests.map(r => <tr key={r.id}><td>{r.courseCode}</td><td>{r.reasonCategory}<p>{r.reasonDetails}</p></td><td>{r.status}</td><td>{r.responseNote || 'Awaiting decision'}</td></tr>)}</tbody></table></div>}
  </section>;
}

export function MandatoryRemovalRequestsPage() {
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState('');
  const [advisors, setAdvisors] = useState([]);
  const [search, setSearch] = useState('');
  const [advisorId, setAdvisorId] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    getMandatoryRemovalRequests(controller.signal).then(result => { if (!controller.signal.aborted) { setRequests(result.requests); setAdvisors(result.advisors || []); } })
      .catch(e => { if (!controller.signal.aborted) setError(errorMessage(e, 'Unable to load removal requests.')); });
    return () => controller.abort();
  }, [revision]);
  const selected = requests?.find(r => r.id === selectedId);
  const invalidDates = dateFrom && dateTo && dateFrom > dateTo;
  const query = search.trim().toLowerCase();
  const filteredRequests = (requests || []).filter(r => {
    const created = new Date(r.createdAt);
    const submitted = [created.getFullYear(), String(created.getMonth() + 1).padStart(2, '0'), String(created.getDate()).padStart(2, '0')].join('-');
    return !invalidDates && (!query || [r.universityId, r.courseCode, r.advisorName, r.advisorEmail].some(value => String(value || '').toLowerCase().includes(query)))
      && (!advisorId || r.advisorId === advisorId) && (!status || r.status === status)
      && (!dateFrom || submitted >= dateFrom) && (!dateTo || submitted <= dateTo);
  });
  function clearFilters() { setSearch(''); setAdvisorId(''); setStatus(''); setDateFrom(''); setDateTo(''); }
  async function decide(decision) {
    if (!selected || busy || !note.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await reviewMandatoryRemoval(selected.id, { decision, responseNote: note, expectedVersion: selected.version });
      setRequests(result.requests); setAdvisors(result.advisors || []); setSelectedId(null); setNote(''); setNotice('Removal request ' + decision.toLowerCase() + '.');
    } catch (e) { setError(errorMessage(e, 'Unable to review the request.')); setRevision(value => value + 1); }
    finally { setBusy(false); }
  }
  return <div className="page-container" style={{ padding: 24 }}>
    <div className="page-heading"><div><p className="eyebrow">ADVISING MANAGEMENT</p><h1>Mandatory course removal requests</h1><p>Review advisor requests to remove failed or unattended mandatory courses.</p></div><button className="secondary" type="button" disabled={busy} onClick={() => { setSelectedId(null); setError(''); setRevision(r => r + 1); }}>Refresh requests</button></div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="data-card" aria-label="Removal request search and filters" style={{ padding: 24, marginBottom: 24 }}>
      <label>Search removal requests<input type="search" aria-label="Search removal requests" value={search} onChange={e => setSearch(e.target.value)} placeholder="Student ID, course code, advisor name or GUC email" /></label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 16, marginTop: 16 }}>
        <label>Advisor<select aria-label="Filter by advisor" value={advisorId} onChange={e => setAdvisorId(e.target.value)}><option value="">All advisors</option>{advisors.map(a => <option key={a.id} value={a.id}>{a.fullName}</option>)}</select></label>
        <label>Request status<select aria-label="Request status" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option>Pending</option><option>Approved</option><option>Rejected</option></select></label>
        <label>Submitted from<input type="date" aria-label="Submitted from" value={dateFrom} max={dateTo || undefined} onChange={e => setDateFrom(e.target.value)} /></label>
        <label>Submitted to<input type="date" aria-label="Submitted to" value={dateTo} min={dateFrom || undefined} onChange={e => setDateTo(e.target.value)} /></label>
      </div>
      {invalidDates && <p className="form-error" role="alert">The submission start date must be on or before the end date.</p>}
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginTop: 16 }}><p role="status">{requests ? filteredRequests.length + ' of ' + requests.length + ' requests' : 'Loading requests…'}</p><button type="button" className="secondary" onClick={clearFilters}>Clear filters</button></div>
    </section>
    {!requests ? <ResourceState loading={!error} error={error} retry={() => setRevision(r => r + 1)} /> : <section className="data-card">
      {filteredRequests.length ? <div className="table-scroll"><table><thead><tr><th>Student</th><th>Course</th><th>Advisor</th><th>Academic term</th><th>Submitted</th><th>Status</th><th>Action</th></tr></thead><tbody>{filteredRequests.map(r => <tr key={r.id}>
        <td>{r.studentName}<p className="muted">{r.universityId || 'No student ID'}</p></td><td>{r.courseCode}<p>{r.courseName}</p></td><td>{r.advisorName}<p className="muted">{r.advisorEmail}</p></td><td>{r.termName}</td><td>{new Date(r.createdAt).toLocaleString()}</td><td>{r.status}</td><td><button type="button" className="secondary" disabled={busy} onClick={() => { setSelectedId(r.id); setNote(''); setError(''); }}>View request</button></td>
      </tr>)}</tbody></table></div> : <p style={{ padding: 24 }}>{requests.length ? 'No removal requests match your search and filters.' : 'No mandatory-course removal requests have been submitted.'}</p>}
    </section>}
    {selected && <RemovalRequestDialog selected={selected} busy={busy} error={error} note={note} onNote={setNote} onClose={() => setSelectedId(null)} onDecision={decide} />}
  </div>;
}


function RemovalRequestDialog({ selected, busy, error, note, onNote, onClose, onDecision }) {
  return <Modal title="Mandatory course removal request" onClose={onClose} busy={busy}>
      <div style={{ padding: 24 }}><h3>{selected.studentName} · {selected.courseCode}</h3><p>Student ID: {selected.universityId || 'Not recorded'}</p><p>{selected.courseName} · {selected.creditHours} credit hours</p><p>{selected.termName} · Submitted {new Date(selected.createdAt).toLocaleString()}</p><p>Requested by {selected.advisorName} ({selected.advisorEmail})</p><h3>{selected.reasonCategory}</h3><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selected.reasonDetails}</p><p>Status: {selected.status}</p>
        {selected.status === 'Pending' ? <><p>Approval removes this course from the mandatory list and its unprocessed draft, including assigned slots. Rejection leaves it mandatory.</p><label>Coordinator response note<textarea aria-label="Coordinator response note" rows={3} required maxLength={2000} disabled={busy} value={note} onChange={e => onNote(e.target.value)} /></label><div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 16 }}><button type="button" className="secondary" disabled={busy || !note.trim()} onClick={() => onDecision('Rejected')}>Reject request</button><button type="button" className="primary" disabled={busy || !note.trim()} onClick={() => onDecision('Approved')}>Approve removal</button></div></> : <><h3>Coordinator response</h3><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selected.responseNote}</p><p>{selected.reviewer} · {selected.reviewedAt ? new Date(selected.reviewedAt).toLocaleString() : ''}</p></>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </Modal>;
}
