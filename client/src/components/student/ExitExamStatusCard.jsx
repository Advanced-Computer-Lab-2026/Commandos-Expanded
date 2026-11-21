import { formatDateTime } from '../../utils/presentation';
import PageNumbers from '../common/PageNumbers';
import PortalState from '../layout/PortalState';
import { useWorkspaceRefresh } from '../layout/useWorkspaceRefresh';
import { useEffect, useState } from 'react';
import { useResource } from '../admin/adminHooks';
import { getMyExitExamRequests } from '../../api/exitExamApi';
import TableDetailRow from '../layout/TableDetailRow';
import StatusBadge from '../layout/StatusBadge';
import Modal from '../admin/Modal';

const loadRequests = (query, signal) => getMyExitExamRequests(query.page, signal);
const displayDate = formatDateTime;

export default function ExitExamStatusCard() {
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const resource = useResource(loadRequests, { page });
  const reload = resource.reload;
  useWorkspaceRefresh(reload);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) reload(); };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [reload]);
  return <section aria-labelledby="exit-exam-status-heading" style={{ marginTop: 28 }}>
    <div className="page-heading"><div><h2 id="exit-exam-status-heading">My exit-exam requests</h2>
      <p>View requests submitted for you and the Coordinator response.</p></div></div>
    {resource.loading && <p role="status">Loading exit-exam requests...</p>}
    {resource.error && <div role="alert"><p className="form-error">{resource.error}</p>
      <button type="button" className="secondary" onClick={reload}>Retry</button></div>}
    {resource.data?.items.length === 0 && <PortalState title="No exit-exam requests yet" description="Requests and coordinator decisions will appear here when your advisor submits them." />}
    {!!resource.data?.items.length && <div className="table-scroll"><table><thead><tr><th>Course</th><th>Advisor</th><th>Submitted (Cairo)</th><th>Status</th><th>Coordinator response</th></tr></thead><tbody>{resource.data.items.map(request => <TableDetailRow key={request._id} onOpen={() => setSelectedId(request._id)}><td>{request.course?.code || 'Unavailable course'}</td><td>{request.advisor?.fullName || 'Unavailable'}</td><td>{displayDate(request.createdAt)}</td><td><StatusBadge>{request.status}</StatusBadge></td><td>{request.coordinatorResponseNote || 'No response yet'}</td></TableDetailRow>)}</tbody></table></div>}
    {resource.data?.items.filter(request => request._id === selectedId).map(request => <Modal variant="sheet" key={request._id} title="Exit-exam request" onClose={() => setSelectedId(null)}><article className="modal-body">
      <h3>{request.course?.code || 'Unavailable course'}{request.course?.name ? ` - ${request.course.name}` : ''}</h3>
      <p><strong>Status: {request.status}</strong></p>
      <p>Requesting advisor: {request.advisor?.fullName || 'Unavailable'}</p>
      <p>Submitted: {displayDate(request.createdAt)}</p>
      <p>Reason: {request.reasonWhyCannotBeRepeated || 'No explanation recorded.'}</p>
      <h4>Coordinator response</h4>
      <p>{request.coordinatorResponseNote || (request.status === 'Pending' ? 'Awaiting Coordinator review.' : 'No response note recorded.')}</p>
      {request.reviewedBy?.fullName && <p>Reviewed by: {request.reviewedBy.fullName}</p>}
      {request.reviewedAt && <p>Decision date: {displayDate(request.reviewedAt)}</p>}
    </article></Modal>)}
    {resource.data && resource.data.total > resource.data.limit && <PageNumbers page={resource.data.page} total={resource.data.total} limit={resource.data.limit} noun="requests" disabled={resource.loading} onPage={setPage} />}
  </section>;
}
