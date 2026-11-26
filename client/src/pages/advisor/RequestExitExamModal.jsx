import PortalState from '../../components/layout/PortalState';
import { useEffect, useRef, useState } from 'react';
import Modal from '../../components/admin/Modal';
import RefreshButton from '../../components/layout/RefreshButton';
import StatusBadge from '../../components/layout/StatusBadge';
import { getExitExamContext, getExitExamRequests, createExitExamRequest } from '../../api/exitExamApi';

export default function RequestExitExamModal({ studentId, onClose, onSuccess, inline = false, onBusyChange }) {
  const [resource, setResource] = useState({ data: null, requests: [], loading: true, error: '' });
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  const [requestAgain, setRequestAgain] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getExitExamContext(studentId, controller.signal), getExitExamRequests({ studentId }, controller.signal)])
      .then(([data, history]) => { if (!controller.signal.aborted) setResource({ data, requests: history.items, loading: false, error: '' }); })
      .catch(error => { if (!controller.signal.aborted) setResource({ data: null, requests: [], loading: false,
        error: error.response?.data?.message || 'Could not load exit-exam information.' }); });
    return () => controller.abort();
  }, [studentId, revision]);
  async function submit(event) {
    event.preventDefault();
    if (inFlight.current || !resource.data?.eligible) return;
    inFlight.current = true; setBusy(true); onBusyChange?.(true); setResource(previous => ({ ...previous, error: '' }));
    try {
      await createExitExamRequest({ studentId, courseId: resource.data.course.id, reasonWhyCannotBeRepeated: reason.trim() });
      onSuccess?.();
      if (inline) { setRequestAgain(false); setReason(''); setResource(previous => ({ ...previous, loading: true })); setRevision(value => value + 1); }
      else onClose();
    } catch (error) { setResource(previous => ({ ...previous, error: error.response?.data?.message || 'Could not create the request.' })); }
    finally { inFlight.current = false; setBusy(false); onBusyChange?.(false); }
  }
  const existing = resource.requests.some(item => ['Pending', 'Approved'].includes(item.status)
    && item.course?._id === resource.data?.course?.id);
  const displayedRequests = resource.requests.filter(request => ['Pending', 'Approved', 'Rejected'].includes(request.status));
  const hasRequests = displayedRequests.length > 0;
  const showResponses = displayedRequests.some(request => ['Approved', 'Rejected'].includes(request.status));
  const showForm = Boolean(resource.data?.eligible) && !existing && (!hasRequests || requestAgain);
  const requestTable = hasRequests && <div className="table-scroll"><table className={`advisor-exit-exam-requests${showResponses ? ' advisor-exit-exam-requests--responses' : ''}`}>
    <caption className="sr-only">Exit-exam requests for this student</caption>
    <thead><tr><th scope="col">Course</th><th scope="col">Reason</th><th scope="col">Status</th>{showResponses && <th scope="col">Coordinator response</th>}</tr></thead>
    <tbody>{displayedRequests.map(request => <tr key={request._id}>
      <td><strong>{request.course?.name || 'Course unavailable'}</strong><span className="cell-subtitle">{request.course?.code}{request.course?._id === resource.data?.course?.id && resource.data?.course?.creditHours != null ? ` · ${resource.data.course.creditHours} credits` : ''}</span></td>
      <td>{request.reasonWhyCannotBeRepeated}</td>
      <td><StatusBadge>{request.status}</StatusBadge></td>
      {showResponses && <td>{request.coordinatorResponseNote || (request.status === 'Pending' ? 'Awaiting response' : 'No response note recorded.')}</td>}
    </tr>)}</tbody>
  </table></div>;
  const requestAgainButton = hasRequests && resource.data?.eligible && !existing && !requestAgain
    && <button type="button" className="secondary" disabled={busy} onClick={() => setRequestAgain(true)}>Request another exit exam</button>;
  const canSend = Boolean(resource.data?.eligible) && !existing && !busy && Boolean(reason.trim());
  if (inline && resource.loading) return <PortalState tone="loading" compact title="Checking exit-exam eligibility" />;
  if (inline && resource.data && !resource.data.eligible && !hasRequests) return <div className="exit-exam-eligibility-error" role="alert">
    <p><strong>The student must have exactly one remaining failed course to request an exit exam.</strong></p>
    {resource.data.course?.isFailed && <p>{resource.data.reason}</p>}
  </div>;
  if (inline) return <section className="advisor-exit-exam-content" aria-label="Exit-exam eligibility and requests">
    {!hasRequests && <h2>Eligibility and requests</h2>}
    {resource.loading && <PortalState tone="loading" compact title="Checking remaining courses and valid placements" />}
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    {resource.error && !resource.data && <button type="button" className="secondary" disabled={busy || resource.loading} onClick={() => { setResource(previous => ({ ...previous, loading: true, error: '' })); setRevision(value => value + 1); }}>Try again</button>}

    {requestTable}
    {requestAgainButton}
    {showForm && <>
      <p><strong>{resource.data.student.fullName}</strong></p><p>{resource.data.reason}</p>
      {resource.data.course && <p>{resource.data.course.code} - {resource.data.course.name} ({resource.data.course.creditHours} credits)</p>}
      {existing && <PortalState tone="info" compact title="A request already exists for this course" description="The existing request is pending or approved." />}
      <form onSubmit={submit}><fieldset disabled={busy || !resource.data.eligible || existing} style={{ border: 0, padding: 0 }}>
        <label>Why can this course not be repeated before graduation?
          <textarea required rows={4} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label>
        <p className="muted">Explain why no valid placement exists in the next Winter, Spring or Summer term.</p>
        <button type="submit" className="primary" disabled={!reason.trim()}>{busy ? 'Submitting...' : 'Send exit-exam request'}</button>
      </fieldset></form>
    </>}

  </section>;
  return <Modal title="Request an exit exam" onClose={onClose} busy={busy}>
    <div className="modal-body exit-exam-body">
      <div className="exit-exam-toolbar">
        <RefreshButton label="Refresh eligibility and requests" disabled={busy || resource.loading} onClick={() => {
          setResource(previous => ({ ...previous, loading: true, error: '' })); setRevision(value => value + 1);
        }} />
      </div>
      {resource.loading && <PortalState tone="loading" compact title="Checking remaining courses and valid placements" />}
      {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
      {requestTable}
    {requestAgainButton}
      {showForm && <>
        <div className="exit-exam-summary">
          <h3>{resource.data.student.fullName}</h3>
          <p>{resource.data.reason}</p>
          {resource.data.course && <p className="exit-exam-course">{resource.data.course.code} - {resource.data.course.name} ({resource.data.course.creditHours} credits)</p>}
        </div>
        {existing && <p role="status" className="info-strip">You already have a pending or approved request for this course.</p>}
        <form id="exit-exam-form" onSubmit={submit}><fieldset disabled={busy || !resource.data.eligible || existing} style={{ border: 0, padding: 0, margin: 0 }}>
          <label>Why can this course not be repeated before graduation?
            <textarea required rows={4} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label>
          <p className="muted">Explain why no valid placement exists in the next Winter, Spring or Summer term.</p>
        </fieldset></form>
      </>}

    </div>
    <footer className="modal-actions">
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Close</button>
      {showForm && <button type="submit" form="exit-exam-form" className="primary" disabled={!canSend}>{busy ? 'Submitting...' : 'Send exit-exam request'}</button>}
    </footer>
  </Modal>;
}
