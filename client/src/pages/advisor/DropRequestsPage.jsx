import { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, X } from 'lucide-react';
import ClickableTableRow from '../../components/common/ClickableTableRow';
import PortalState from '../../components/layout/PortalState';
import { getCourseDropRequests, reviewCourseDropRequest } from '../../api/courseDropRequestApi';
import './dropRequests.css';

const dateLabel = value => value ? new Date(value).toLocaleString() : '—';

export default function DropRequestsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [busyId, setBusyId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getCourseDropRequests()
      .then(result => { if (!cancelled) setItems(result.items || []); })
      .catch(error => {
        if (!cancelled) setLoadError(error.response?.data?.message || 'Drop requests could not be loaded.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setLoading(true);
    setLoadError('');
    setNotice('');
    setActionError('');
    setReloadKey(value => value + 1);
  }, []);

  const decide = async (event, request, status) => {
    event.stopPropagation();
    setBusyId(request.id);
    setActionError('');
    setNotice('');
    try {
      const result = await reviewCourseDropRequest(request.id, status);
      setItems(previous => previous.map(item => item.id === request.id ? result.request : item));
      setNotice(`Request ${status.toLowerCase()}.`);
    } catch (error) {
      setActionError(error.response?.data?.message || 'The decision could not be saved. Please try again.');
    } finally {
      setBusyId('');
    }
  };

  return <div className="dr-page">
    <div className="page-heading">
      <div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Drop Requests</h1><p>Review course drop requests from your assigned students.</p></div>
      <button type="button" className="secondary dr-refresh" onClick={reload} disabled={loading}><RefreshCw size={16} aria-hidden="true" />Refresh</button>
    </div>
    {notice && <p className="dr-notice" role="status">{notice}</p>}
    {actionError && <p className="form-error" role="alert">{actionError}</p>}
    {loading && <PortalState tone="loading" title="Loading drop requests" description="Retrieving requests from your advising roster." />}
    {!loading && loadError && <PortalState tone="error" title="Requests could not be loaded" description={loadError} actionLabel="Try again" onAction={reload} />}
    {!loading && !loadError && items.length === 0 && <PortalState title="No course drop requests" description="Requests from your assigned advising students will appear here." />}
    {!loading && !loadError && items.length > 0 && <div className="dr-table-scroll">
      <table className="dr-table">
        <caption className="sr-only">Course drop requests</caption>
        <thead><tr><th scope="col">Student</th><th scope="col">Course</th><th scope="col">Reason</th><th scope="col">Submitted</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Decision</span></th></tr></thead>
        <tbody>{items.map(request => <ClickableTableRow key={request.id} onOpen={() => setSelectedId(request.id)}
          label={`${request.student?.fullName || 'Student'}, ${request.course?.code || 'course'} drop request, ${request.status}`}
          className={selectedId === request.id ? 'dr-row--selected' : ''}>
          <td><strong>{request.student?.fullName || 'Unavailable student'}</strong><span className="cell-subtitle">{request.student?.studentId || 'No student ID'}</span></td>
          <td><strong>{request.course?.code || 'Course unavailable'}</strong><span className="cell-subtitle">{request.course?.name || ''}</span></td>
          <td className="dr-reason">{request.reason}</td>
          <td>{dateLabel(request.createdAt)}</td>
          <td><span className={`dr-status dr-status--${request.status.toLowerCase()}`}>{request.status}</span></td>
          <td><div className="dr-actions">
            {request.status === 'Pending' ? <>
              <button type="button" className="dr-approve" disabled={Boolean(busyId)} onClick={event => decide(event, request, 'Approved')}><Check size={15} aria-hidden="true" />Approve</button>
              <button type="button" className="dr-reject" disabled={Boolean(busyId)} onClick={event => decide(event, request, 'Rejected')}><X size={15} aria-hidden="true" />Reject</button>
            </> : <span className="dr-reviewed">Reviewed {request.reviewedAt ? dateLabel(request.reviewedAt) : ''}</span>}
          </div></td>
        </ClickableTableRow>)}</tbody>
      </table>
    </div>}
  </div>;
}
