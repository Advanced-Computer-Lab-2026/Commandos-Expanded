import PortalState from '../../components/layout/PortalState';
import RefreshButton from '../../components/layout/RefreshButton';
import PortalSelect from '../../components/common/PortalSelect';
import { useEffect, useRef, useState } from 'react';
import Modal from '../../components/admin/Modal';
import { useResource } from '../../components/admin/adminHooks';
import { decideExitExamRequest, getExitExamContext, getExitExamRequests } from '../../api/exitExamApi';

export default function ExitExamDecisionModal({ request, onClose, onSuccess }) {
  const [decision, setDecision] = useState('Approved'), [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [eligibility, setEligibility] = useState(null), [eligibilityError, setEligibilityError] = useState('');
  const inFlight = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    getExitExamContext(request.student?._id, controller.signal).then(data => { if (!controller.signal.aborted) setEligibility(data); })
      .catch(failure => { if (!controller.signal.aborted) setEligibilityError(failure.response?.data?.message || 'Could not check current eligibility.'); });
    return () => controller.abort();
  }, [request.student?._id]);
  async function submit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try {
      await decideExitExamRequest(request._id, { decision, note: note.trim(), updatedAt: request.updatedAt });
      onSuccess?.(); onClose();
    } catch (failure) { setError(failure.response?.data?.message || 'Could not save the decision.'); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <Modal title="Decide exit-exam request" busy={busy} onClose={onClose}>
    <form className="exit-exam-decision-form" onSubmit={submit}>
    <div className="modal-body">
    <div className="exit-exam-request-summary">
      <p><strong>{request.student?.fullName}</strong> ({request.student?.studentId}) · {request.course?.code}</p>
      <p>Advisor: {request.advisor?.fullName}</p><p>Explanation: {request.reasonWhyCannotBeRepeated}</p>
    </div>
    {eligibility && <p>{eligibility.reason}</p>}
    {eligibilityError && <p role="alert" className="form-error">{eligibilityError}</p>}
    {!eligibility && !eligibilityError && <p role="status">Checking current eligibility...</p>}
    <fieldset disabled={busy} className="exit-exam-decision-fields">
      <label className="exit-exam-decision-select">Decision<PortalSelect label="Decision" value={decision} onChange={event => setDecision(event.target.value)}>
        <option value="Approved">Approve</option><option value="Rejected">Reject</option></PortalSelect></label>
      <label>Response note<textarea required maxLength={2000} rows={4} value={note} onChange={event => setNote(event.target.value)} /></label>
    </fieldset>
    {error && <p role="alert" className="form-error">{error}</p>}
    </div>
    <footer className="modal-actions exit-exam-decision-actions">
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button>
      <button type="submit" className="primary" disabled={busy || !note.trim() || (decision === 'Approved' && !eligibility?.eligible)}>{busy ? 'Saving...' : 'Save decision'}</button>
    </footer>
    </form>
  </Modal>;
}

const loadRequests = (query, signal) => getExitExamRequests(query, signal);
export function ExitExamReviewPage() {
  const [status, setStatus] = useState('Pending'), [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null), [notice, setNotice] = useState('');
  const resource = useResource(loadRequests, { ...(status ? { status } : {}), page });
  return <div className="advising-content exit-exam-review-page"><div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Exit-exam requests</h1></div>
    <div className="portal-page-actions"><RefreshButton label="Refresh requests" disabled={resource.loading} onClick={resource.reload} /></div></div>
    <div className="workspace-controls"><label className="exit-exam-status-filter">Status<PortalSelect label="Status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
      <option value="">All statuses</option>{['Pending', 'Approved', 'Rejected'].map(value => <option key={value}>{value}</option>)}
    </PortalSelect></label>
    </div>
    {notice && <p role="status">{notice}</p>}{resource.loading && <p role="status">Loading requests...</p>}
    {resource.error && <p role="alert" className="form-error">{resource.error}</p>}
    {resource.data?.items.length === 0 && <PortalState tone={status ? "filtered" : "empty"} title={status ? "No matching exit-exam requests" : "No exit-exam requests yet"} description={status ? "No requests match the selected status. Choose all statuses to see other requests." : "Advisor exit-exam requests will appear here when submitted."} actionLabel={status ? "Clear filters" : undefined} onAction={status ? ()=>{setStatus('');setPage(1);} : undefined} />}
    {resource.data?.items.map(request => <article className="data-card" style={{ padding: 20, marginTop: 16 }} key={request._id}>
      <h2>{request.student?.fullName || 'Student unavailable'} | {request.course?.code || 'Course unavailable'}</h2>
      <p>{request.status} | Advisor: {request.advisor?.fullName || 'Unavailable'}</p><p>{request.reasonWhyCannotBeRepeated}</p>
      {request.coordinatorResponseNote && <p>Response: {request.coordinatorResponseNote}</p>}
      {request.status === 'Pending' && <button type="button" className="text-button portal-row-action" onClick={() => setSelected(request)}>Review request</button>}
    </article>)}
    {resource.data && <nav className="actions" aria-label="Exit-exam request pages">
      <button type="button" className="secondary" disabled={resource.loading || page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
      <span>Page {page} of {Math.max(1, Math.ceil(resource.data.total / resource.data.limit))}</span>
      <button type="button" className="secondary" disabled={resource.loading || page * resource.data.limit >= resource.data.total} onClick={() => setPage(value => value + 1)}>Next</button>
    </nav>}
    {selected && <ExitExamDecisionModal request={selected} onClose={() => setSelected(null)} onSuccess={() => { setNotice('Exit-exam decision saved.'); resource.reload(); }} />}
  </div>;
}
