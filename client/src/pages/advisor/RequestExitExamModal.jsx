import RefreshButton from '../../components/layout/RefreshButton';
import { useEffect, useRef, useState } from 'react';
import Modal from '../../components/admin/Modal';
import { getExitExamContext, getExitExamRequests, createExitExamRequest } from '../../api/exitExamApi';

export default function RequestExitExamModal({ studentId, onClose, onSuccess }) {
  const [resource, setResource] = useState({ data: null, requests: [], loading: true, error: '' });
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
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
    inFlight.current = true; setBusy(true); setResource(previous => ({ ...previous, error: '' }));
    try {
      await createExitExamRequest({ studentId, courseId: resource.data.course.id, reasonWhyCannotBeRepeated: reason.trim() });
      onSuccess?.(); onClose();
    } catch (error) { setResource(previous => ({ ...previous, error: error.response?.data?.message || 'Could not create the request.' })); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const existing = resource.requests.some(item => ['Pending', 'Approved'].includes(item.status)
    && item.course?._id === resource.data?.course?.id);
  return <Modal title="Request an exit exam" onClose={onClose} busy={busy}>
    {resource.loading && <p role="status">Checking remaining courses and valid placements...</p>}
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    <RefreshButton label="Refresh eligibility and requests" disabled={busy || resource.loading} onClick={() => {
      setResource(previous => ({ ...previous, loading: true, error: '' })); setRevision(value => value + 1);
    }} />
    {resource.data && <>
      <p><strong>{resource.data.student.fullName}</strong></p><p>{resource.data.reason}</p>
      {resource.data.course && <p>{resource.data.course.code} - {resource.data.course.name} ({resource.data.course.creditHours} credits)</p>}
      {existing && <p role="status">You already have a pending or approved request for this course.</p>}
      <form onSubmit={submit}><fieldset disabled={busy || !resource.data.eligible || existing} style={{ border: 0, padding: 0 }}>
        <label>Why can this course not be repeated before graduation?
          <textarea required rows={4} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label>
        <p className="muted">Explain why no valid placement exists in the next Winter, Spring or Summer term.</p>
        <button type="submit" className="primary" disabled={!reason.trim()}>{busy ? 'Submitting...' : 'Send exit-exam request'}</button>
      </fieldset></form>
    </>}
    {resource.requests.length > 0 && <section><h3>Your exit-exam requests for this student</h3>{resource.requests.map(request => <article key={request._id} className="info-strip">
      <strong>{request.course?.code || 'Course unavailable'} - {request.status}</strong>
      <p>{request.reasonWhyCannotBeRepeated}</p>
      <p>Coordinator response: {request.coordinatorResponseNote || 'Awaiting response.'}</p>
    </article>)}</section>}
    <button type="button" className="secondary" disabled={busy} onClick={onClose}>Close</button>
  </Modal>;
}
