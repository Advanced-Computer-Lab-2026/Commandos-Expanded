import { useEffect, useState } from 'react';
import { getMySlotChangeRequests } from '../../api/studentSlotChangeApi';
import WithdrawSlotChangeButton from './WithdrawSlotChangeButton';

const labels = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const dateLabel = value => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime())
    ? date.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', timeZoneName: 'short' }) : 'Unavailable';
};

function SlotDetails({ slot }) {
  return slot ? <p>Group {slot.groupNumber || 'Unavailable'} | {slot.day || 'Day unavailable'}{' '}
    {slot.startTime || '?'}-{slot.endTime || '?'} | Room: {slot.room || 'Unavailable'}</p>
    : <p>Slot details unavailable.</p>;
}

export default function MySlotChangeRequestsList({ refreshKey = 0 }) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ data: null, loading: true, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    getMySlotChangeRequests(page, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(data.total / data.limit));
        if (page > lastPage) { setPage(lastPage); return; }
        setResult({ data, loading: false, error: '' });
      })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ data: null, loading: false,
          error: error.response?.data?.message || 'Could not load your slot-change requests.' });
      });
    return () => controller.abort();
  }, [page, revision, refreshKey]);

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setRevision(value => value + 1);
    };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  function refresh() {
    setResult(previous => ({ ...previous, loading: true, error: '' }));
    setRevision(value => value + 1);
  }
  function changePage(next) {
    setResult({ data: null, loading: true, error: '' });
    setPage(next);
  }

  const data = result.data;
  return <section aria-labelledby="my-slot-change-requests-heading" style={{ marginTop: 28 }}>
    <div className="page-heading">
      <div><h2 id="my-slot-change-requests-heading">My slot-change requests</h2>
        <p>View requests from all academic terms and the advisor or coordinator response.</p></div>
      <button type="button" className="secondary" disabled={result.loading} onClick={refresh}>Refresh requests</button>
    </div>
    {result.loading && <p role="status">Loading requests...</p>}
    {result.error && <div role="alert"><p className="form-error">{result.error}</p>
      <button type="button" className="secondary" onClick={refresh}>Retry</button></div>}
    {data && <>
      {!data.items.length && <p role="status">You have no slot-change requests yet.</p>}
      {data.items.map(request => <article key={request.id} className="data-card" style={{ padding: 20, marginBottom: 16 }}>
        <h3>{request.course.code}{request.course.name ? ` - ${request.course.name}` : ''}</h3>
        <p><strong>Status: {request.status}</strong> | {labels[request.componentType] || request.componentType}</p>
        <p>{request.term ? `${request.term.name} ${request.term.academicYear}` : 'Term unavailable'}</p>
        <p className="muted">Submitted: {dateLabel(request.createdAt)}</p>
        <h4>Slot at submission</h4><SlotDetails slot={request.currentSlot} />
        {request.preferenceNote && <p>Preference: {request.preferenceNote}</p>}
        <h4>Advisor or coordinator response</h4>
        <p>{request.responseNote || (request.status === 'Pending' ? 'Awaiting staff review.'
          : request.status === 'Withdrawn' ? 'This request was withdrawn.' : 'No response note recorded.')}</p>
        {request.resolvedBy && <p>{request.resolvedBy.fullName}{request.resolvedBy.role ? ` (${request.resolvedBy.role})` : ''}</p>}
        {request.resolvedAt && <p>Decision date: {dateLabel(request.resolvedAt)}</p>}
        {request.status === 'Approved' && <><h4>Approved replacement slot</h4><SlotDetails slot={request.approvedReplacementSlot} /></>}
        <WithdrawSlotChangeButton request={request} onWithdrawn={refresh} />
      </article>)}
      {data.total > data.limit && <nav aria-label="Slot-change request pages" className="actions">
        <button type="button" className="secondary" disabled={result.loading || page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
        <span>Page {data.page} of {Math.ceil(data.total / data.limit)}</span>
        <button type="button" className="secondary" disabled={result.loading || page * data.limit >= data.total} onClick={() => changePage(page + 1)}>Next</button>
      </nav>}
    </>}
  </section>;
}
