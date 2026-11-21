import { formatDateTime as dateLabel } from "../../utils/presentation";
import PageNumbers from '../common/PageNumbers';
import { useEffect, useState } from 'react';
import { getMySlotChangeRequests } from '../../api/studentSlotChangeApi';
import WithdrawSlotChangeButton from './WithdrawSlotChangeButton';
import RequestStatusButtons from './RequestStatusButtons';
import TableDetailRow from '../layout/TableDetailRow';
import StatusBadge from '../layout/StatusBadge';
import Modal from '../admin/Modal';

const labels = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };


function SlotDetails({ slot }) {
  return slot ? <p>Group {slot.groupNumber || 'Unavailable'} | {slot.day || 'Day unavailable'}{' '}
    {slot.startTime || '?'}-{slot.endTime || '?'} | Room: {slot.room || 'Unavailable'}</p>
    : <p>Slot details unavailable.</p>;
}

export default function MySlotChangeRequestsList({ refreshKey = 0 }) {
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [status, setStatus] = useState('Pending');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ data: null, loading: true, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    getMySlotChangeRequests(page, controller.signal, status)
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
  }, [page, revision, refreshKey, status]);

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
  function changeStatus(next) {
    if (next === status) return;
    setResult({ data: null, loading: true, error: '' });
    setPage(1);
    setStatus(next);
  }

  const data = result.data;
  return <section className="my-slot-change-requests" aria-labelledby="my-slot-change-requests-heading" style={{ marginTop: 28 }}>
    <div className="page-heading">
      <div><h2 id="my-slot-change-requests-heading">My slot-change requests</h2>
        <p>View requests from all academic terms and the advisor or coordinator response.</p></div>
    </div>
    <RequestStatusButtons statuses={['Pending', 'Approved', 'Rejected', 'Withdrawn']} selected={status} onSelect={changeStatus} label="My slot-change request status" />
    {result.loading && <p role="status">Loading requests...</p>}
    {result.error && <div role="alert"><p className="form-error">{result.error}</p>
      <button type="button" className="secondary" onClick={refresh}>Retry</button></div>}
    {data && <>
      {!data.items.length && <p role="status">You have no {status.toLowerCase()} slot-change requests.</p>}
      {!!data.items.length && <div className="table-scroll"><table><thead><tr><th>Course</th><th>Session</th><th>Term</th><th>Submitted (Cairo)</th><th>Status</th></tr></thead><tbody>{data.items.map(request => <TableDetailRow key={request.id} onOpen={() => setSelectedId(request.id)}><td>{request.course.code}<small>{request.course.name}</small></td><td>{labels[request.componentType] || request.componentType}</td><td>{request.term?.name || 'Unavailable'}</td><td>{dateLabel(request.createdAt)}</td><td><StatusBadge>{request.status}</StatusBadge></td></TableDetailRow>)}</tbody></table></div>}
      {data.items.filter(request => request.id === selectedId).map(request => <Modal variant="sheet" key={request.id} title="Slot-change request details" onClose={() => setSelectedId(null)}><article className="modal-body">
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
      </article></Modal>)}
      {data.total > data.limit && <PageNumbers page={data.page} total={data.total} limit={data.limit} noun="requests" disabled={result.loading} onPage={changePage} />}
    </>}
  </section>;
}
