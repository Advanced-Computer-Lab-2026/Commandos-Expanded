import { formatDateTime } from '../../utils/presentation';
import PortalState from '../layout/PortalState';
import RefreshButton from '../layout/RefreshButton';
import { useEffect, useState } from 'react';
import { useResource } from '../admin/adminHooks';
import { getMyExitExamRequests } from '../../api/exitExamApi';

const loadRequests = (query, signal) => getMyExitExamRequests(query.page, signal);
const displayDate = formatDateTime;

export default function ExitExamStatusCard() {
  const [page, setPage] = useState(1);
  const resource = useResource(loadRequests, { page });
  const reload = resource.reload;
  useEffect(() => {
    const refresh = () => { if (!document.hidden) reload(); };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [reload]);
  return <section aria-labelledby="exit-exam-status-heading" style={{ marginTop: 28 }}>
    <div className="page-heading"><div><h2 id="exit-exam-status-heading">My exit-exam requests</h2>
      <p>View requests submitted for you and the Coordinator response.</p></div>
      <RefreshButton label="Refresh exit-exam status" onClick={reload} disabled={resource.loading} /></div>
    {resource.loading && <p role="status">Loading exit-exam requests...</p>}
    {resource.error && <div role="alert"><p className="form-error">{resource.error}</p>
      <button type="button" className="secondary" onClick={reload}>Retry</button></div>}
    {resource.data?.items.length === 0 && <PortalState title="No exit-exam requests yet" description="Requests and coordinator decisions will appear here when your advisor submits them." />}
    {resource.data?.items.map(request => <article key={request._id} className="data-card" style={{ padding: 20, marginBottom: 16 }}>
      <h3>{request.course?.code || 'Unavailable course'}{request.course?.name ? ` - ${request.course.name}` : ''}</h3>
      <p><strong>Status: {request.status}</strong></p>
      <p>Requesting advisor: {request.advisor?.fullName || 'Unavailable'}</p>
      <p>Submitted: {displayDate(request.createdAt)}</p>
      <p>Reason: {request.reasonWhyCannotBeRepeated || 'No explanation recorded.'}</p>
      <h4>Coordinator response</h4>
      <p>{request.coordinatorResponseNote || (request.status === 'Pending' ? 'Awaiting Coordinator review.' : 'No response note recorded.')}</p>
      {request.reviewedBy?.fullName && <p>Reviewed by: {request.reviewedBy.fullName}</p>}
      {request.reviewedAt && <p>Decision date: {displayDate(request.reviewedAt)}</p>}
    </article>)}
    {resource.data && resource.data.total > resource.data.limit && <nav className="actions" aria-label="My exit-exam request pages">
      <button type="button" className="secondary" disabled={resource.loading || page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
      <span>Page {resource.data.page} of {Math.ceil(resource.data.total / resource.data.limit)}</span>
      <button type="button" className="secondary" disabled={resource.loading || page * resource.data.limit >= resource.data.total} onClick={() => setPage(value => value + 1)}>Next</button>
    </nav>}
  </section>;
}
