import { formatDateTime } from '../../utils/presentation';
import RefreshButton from '../../components/layout/RefreshButton';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import SlotChangeRequestForm from '../../components/student/SlotChangeRequestForm';
import MySlotChangeRequestsList from '../../components/student/MySlotChangeRequestsList';
import { getSlotChangeContext } from '../../api/studentSlotChangeApi';
import '../../components/advising/advising.css';

// Register under the Advising Student protected routes as /student/request-slot-change.
export default function RequestSlotChangePage() {
  const [result, setResult] = useState({ data: null, loading: true, error: '' });
  const [revision, setRevision] = useState(0);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false), refreshQueued = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    getSlotChangeContext(controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ data, loading: false, error: '' }); })
      .catch(error => {
        if (!controller.signal.aborted) setResult(previous => ({ ...previous, loading: false,
          error: error.response?.data?.message || 'Could not load your assigned slots.' }));
      });
    return () => controller.abort();
  }, [revision]);

  const refresh = useCallback(() => {
    if (pending.current) { refreshQueued.current = true; return; }
    setResult(previous => ({ ...previous, loading: true, error: '' }));
    setRevision(value => value + 1);
  }, []);
  const pendingChanged = useCallback(value => {
    pending.current = value;
    setSubmitting(value);
    if (!value && refreshQueued.current) { refreshQueued.current = false; refresh(); }
  }, [refresh]);

  return <div className="advising-content">
    <div className="page-heading">
      <div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Request a slot change</h1>
        <p>Choose one assigned lecture, tutorial or lab from your completed schedule for staff review.</p></div>
      <div className="actions">
        <Link className="secondary" to="/student/registered-courses">My registered courses</Link>
        <RefreshButton label="Refresh" onClick={refresh} disabled={result.loading || submitting} />
      </div>
    </div>
    {result.loading && <div className="resource-state" role="status">Loading your assigned slots...</div>}
    {result.error && <div className="resource-state" role="alert"><p className="form-error">{result.error}</p>
      <button type="button" className="secondary" onClick={refresh}>Retry</button></div>}
    {result.data && <>
      <div className="info-strip">
        <strong>{result.data.term?.name || 'No current academic term'}</strong>
        {result.data.schedule && <p>Schedule status: {result.data.schedule.status}</p>}
        {result.data.term?.advisingDeadline && <p>Advising deadline: {formatDateTime(result.data.term.advisingDeadline)}</p>}
      </div>
      <SlotChangeRequestForm key={`${result.data.term?._id || result.data.term?.id || ''}:${result.data.schedule?.id || ''}`} data={result.data} refreshing={result.loading} onPendingChange={pendingChanged} onSubmitted={() => setHistoryRevision(value => value + 1)} />
    </>}
    <MySlotChangeRequestsList key={historyRevision} refreshKey={revision} />
  </div>;
}
