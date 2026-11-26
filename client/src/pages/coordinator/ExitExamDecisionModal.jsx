import StatusBadge from '../../components/layout/StatusBadge';
import ClickableTableRow from '../../components/common/ClickableTableRow';
import { formatDateTime } from '../../utils/presentation';
import PortalState from '../../components/layout/PortalState';
import PortalSelect from '../../components/common/PortalSelect';
import PageNumbers from '../../components/common/PageNumbers';
import { useEffect, useRef, useState } from 'react';
import Modal from '../../components/admin/Modal';
import { useResource } from '../../components/admin/adminHooks';
import { decideExitExamRequest, getExitExamContext, getExitExamRequests } from '../../api/exitExamApi';

export default function ExitExamDecisionModal({ request, onClose, onSuccess }) {
  const readOnly = request.status !== 'Pending';
  const [decision, setDecision] = useState('Approved'), [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [eligibility, setEligibility] = useState(null), [eligibilityError, setEligibilityError] = useState('');
  const inFlight = useRef(false);
  useEffect(() => {
    if (readOnly) return;
    const controller = new AbortController();
    getExitExamContext(request.student?._id, controller.signal).then(data => { if (!controller.signal.aborted) setEligibility(data); })
      .catch(failure => { if (!controller.signal.aborted) setEligibilityError(failure.response?.data?.message || 'Could not check current eligibility.'); });
    return () => controller.abort();
  }, [request.student?._id, readOnly]);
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
  if (readOnly) return <Modal title="Exit-exam request details" onClose={onClose}>
    <div className="modal-body exit-exam-request-summary">
      <p><strong>{request.student?.fullName || 'Student unavailable'}</strong> · {request.student?.studentId || 'ID not recorded'}</p>
      <p><strong>{request.course?.code}</strong> · {request.course?.name}</p>
      <p>Advisor: {request.advisor?.fullName || 'Unavailable'} · {request.advisor?.email || 'Email not recorded'}</p>
      <p>Submitted: {request.createdAt ? formatDateTime(request.createdAt) : 'Not recorded'}</p>
      <p><StatusBadge>{request.status}</StatusBadge></p>
      <p>Reason: {request.reasonWhyCannotBeRepeated || 'Not recorded'}</p>
      <p>Coordinator response: {request.coordinatorResponseNote || 'No response note recorded.'}</p>
      {(request.reviewedBy || request.reviewedAt) && <p>{request.reviewedBy?.fullName || 'Coordinator'}{request.reviewedAt ? ` · ${formatDateTime(request.reviewedAt)}` : ''}</p>}
    </div>
    <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Close</button></footer>
  </Modal>;
  return <Modal hideHeadingText title="Decide exit-exam request" busy={busy} onClose={onClose}>
    <form className="exit-exam-decision-form" onSubmit={submit}>
    <div className="modal-body">
    <div className="exit-exam-request-summary">
      <p><strong>{request.student?.fullName}</strong> ({request.student?.studentId}) · {request.course?.code}</p>
      <p>Advisor: {request.advisor?.fullName}</p><p>Explanation: {request.reasonWhyCannotBeRepeated}</p>
    </div>
    {eligibility && <p>{eligibility.reason}</p>}
    {eligibilityError && <p role="alert" className="form-error">{eligibilityError}</p>}
    {!eligibility && !eligibilityError && <PortalState tone="loading" compact title="Checking current eligibility" />}
    <fieldset disabled={busy} className="exit-exam-decision-fields">
      <label className="exit-exam-decision-select">Decision<PortalSelect label="Decision" value={decision} onChange={event => setDecision(event.target.value)}>
        <option value="Approved">Approve</option><option value="Rejected">Reject</option></PortalSelect></label>
      <label>Response note<textarea required maxLength={2000} rows={4} value={note} onChange={event => setNote(event.target.value)} /></label>
    </fieldset>
    {error && <p role="alert" className="form-error">{error}</p>}
    </div>
    <footer className="modal-actions exit-exam-decision-actions">
      <button type="submit" className="primary" disabled={busy || !note.trim() || (decision === 'Approved' && !eligibility?.eligible)}>{busy ? 'Saving...' : 'Save decision'}</button>
    </footer>
    </form>
  </Modal>;
}

const loadRequests = (query, signal) => getExitExamRequests(query, signal);
export function ExitExamReviewPage() {
  const [status, setStatus] = useState(''), [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null), [notice, setNotice] = useState('');
  const resource = useResource(loadRequests, { ...(status ? { status } : {}), page });
  return <div className="advising-content exit-exam-review-page"><div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Exit-exam requests</h1></div>
    <div className="portal-page-actions"><label className="exit-exam-status-filter">Status<PortalSelect label="Status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
      <option value="">All statuses</option>{['Pending', 'Approved', 'Rejected'].map(value => <option key={value}>{value}</option>)}
    </PortalSelect></label>
    </div></div>
    {notice && <p className="success-message" role="status">{notice}</p>}{resource.loading && <PortalState tone="loading" compact title="Loading requests" />}
    {resource.error && <p role="alert" className="form-error">{resource.error}</p>}
    {resource.data?.items.length === 0 && <PortalState tone={status ? "filtered" : "empty"} title={status ? "No matching exit-exam requests" : "No exit-exam requests yet"} description={status ? "No requests match the selected status. Choose all statuses to see other requests." : "Advisor exit-exam requests will appear here when submitted."} actionLabel={status ? "Clear filters" : undefined} onAction={status ? ()=>{setStatus('');setPage(1);} : undefined} />}
    {!!resource.data?.items.length && <section id="exit-exam-requests" className="data-card">
      <div className="table-scroll"><table className="exit-exam-requests-table">
        <caption className="sr-only">Exit-exam requests and Coordinator responses</caption>
        <thead><tr><th>Student</th><th>Advisor</th><th>Course</th><th>Status</th><th>Reason</th><th>Coordinator response</th></tr></thead>
        <tbody>{resource.data.items.map(request => <ClickableTableRow key={request._id} onOpen={() => setSelected(request)} className={request.status === 'Pending' ? 'request-needs-review' : ''} label={`${request.status === 'Pending' ? 'Review' : 'View'} exit-exam request for ${request.student?.fullName || 'student'}`}>
          <td><strong>{request.student?.fullName || 'Student unavailable'}</strong><span className="cell-subtitle">{request.student?.studentId || 'ID not recorded'}</span></td>
          <td><strong>{request.advisor?.fullName || 'Unavailable'}</strong><span className="cell-subtitle">{request.advisor?.email || 'Email not recorded'}</span></td>
          <td><strong>{request.course?.code || 'Course unavailable'}</strong><span className="cell-subtitle">{request.course?.name || 'Course name not recorded'}</span></td>
          <td><StatusBadge>{request.status}</StatusBadge><span className="cell-subtitle">Submitted: {request.createdAt ? formatDateTime(request.createdAt) : 'Not recorded'}</span></td>
          <td className="exit-exam-request-note">{request.reasonWhyCannotBeRepeated || 'Not recorded'}</td>
          <td className="exit-exam-request-note">{request.coordinatorResponseNote || (request.status === 'Pending' ? 'Awaiting response' : 'No response note recorded.')}
            {(request.reviewedBy || request.reviewedAt) && <span className="cell-subtitle">{request.reviewedBy?.fullName || 'Coordinator'}{request.reviewedAt ? ` · ${formatDateTime(request.reviewedAt)}` : ''}</span>}
          </td>
        </ClickableTableRow>)}</tbody>
      </table></div>
    </section>}
    {resource.data && <PageNumbers page={page} total={resource.data.total || 0} limit={resource.data.limit || 10} noun="requests" disabled={resource.loading} onPage={setPage} />}
    {selected && <ExitExamDecisionModal request={selected} onClose={() => setSelected(null)} onSuccess={() => { setNotice('Exit-exam decision saved.'); resource.reload(); }} />}
  </div>;
}
