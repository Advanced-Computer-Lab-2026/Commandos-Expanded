import { formatDateTime } from '../../utils/presentation';
import PageNumbers from '../common/PageNumbers';
import PortalState from '../layout/PortalState';
import { useWorkspaceRefresh } from '../layout/useWorkspaceRefresh';
import { useEffect, useState } from 'react';
import { useResource } from '../admin/adminHooks';
import { getMyExitExamRequests } from '../../api/exitExamApi';
import StatusBadge from '../layout/StatusBadge';

const loadRequests = (query, signal) => getMyExitExamRequests(query.page, signal);
const displayDate = formatDateTime;

export default function ExitExamStatusCard() {
  const [page, setPage] = useState(1);
  const resource = useResource(loadRequests, { page });
  const reload = resource.reload;
  useWorkspaceRefresh(reload);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) reload(); };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [reload]);
  const showResponses = resource.data?.items.some(request => request.status !== 'Pending');
  return <section aria-label="My exit-exam requests">
    {resource.loading && <PortalState tone="loading" compact title="Loading exit-exam requests" />}
    {resource.error && <div role="alert"><p className="form-error">{resource.error}</p>
      <button type="button" className="secondary" onClick={reload}>Retry</button></div>}
    {resource.data?.items.length === 0 && <PortalState title="No exit-exam requests yet" description="Requests and coordinator decisions will appear here when your advisor submits them." />}
    {!!resource.data?.items.length && <div className="table-scroll"><table className={`advisor-exit-exam-requests${showResponses ? ' advisor-exit-exam-requests--responses' : ''}`}>
      <caption className="sr-only">Your exit-exam requests and Coordinator responses</caption>
      <thead><tr><th scope="col">Course</th><th scope="col">Reason</th><th scope="col">Status</th>{showResponses && <th scope="col">Coordinator response</th>}</tr></thead>
      <tbody>{resource.data.items.map(request => <tr key={request._id}>
        <td><strong>{request.course?.name || 'Unavailable course'}</strong><span className="cell-subtitle">{request.course?.code}</span><span className="cell-subtitle">Advisor: {request.advisor?.fullName || 'Unavailable'}</span></td>
        <td>{request.reasonWhyCannotBeRepeated || 'No explanation recorded.'}</td>
        <td><StatusBadge>{request.status}</StatusBadge><span className="cell-subtitle">Submitted: {displayDate(request.createdAt)}</span></td>
        {showResponses && <td>{request.coordinatorResponseNote || (request.status === 'Pending' ? 'Awaiting Coordinator review.' : 'No response note recorded.')}
          {request.reviewedBy?.fullName && <span className="cell-subtitle">Reviewed by: {request.reviewedBy.fullName}</span>}
          {request.reviewedAt && <span className="cell-subtitle">Decision date: {displayDate(request.reviewedAt)}</span>}
        </td>}
      </tr>)}</tbody>
    </table></div>}
    {resource.data && resource.data.total > resource.data.limit && <PageNumbers page={resource.data.page} total={resource.data.total} limit={resource.data.limit} noun="requests" disabled={resource.loading} onPage={setPage} />}
  </section>;
}
