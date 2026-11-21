import { formatDateTime } from '../../utils/presentation';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SlotChangeRequestForm from '../../components/student/SlotChangeRequestForm';
import MySlotChangeRequestsList from '../../components/student/MySlotChangeRequestsList';
import { getSlotChangeContext } from '../../api/studentSlotChangeApi';
import '../../components/advising/advising.css';
import Modal from '../../components/admin/Modal';

// Register under the Advising Student protected routes as /student/request-slot-change.
export default function RequestSlotChangePage() {
  const [result, setResult] = useState({ data: null, loading: true, error: '' });
  const [revision, setRevision] = useState(0);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [requestOpen, setRequestOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getSlotChangeContext(controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ data, loading: false, error: '' }); })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ data: null, loading: false,
          error: error.response?.data?.message || 'Could not load your assigned slots.' });
      });
    return () => controller.abort();
  }, [revision]);

  function refresh() {
    setResult({ data: null, loading: true, error: '' });
    setRevision(value => value + 1);
  }

  return <div className="advising-content">
    <div className="page-heading">
      <div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Request a slot change</h1>
        <p>Choose one assigned lecture, tutorial or lab from your completed schedule for staff review.</p></div>
      <div className="actions">
        <Link className="secondary" to="/student/registered-courses">My registered courses</Link>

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
      <div className="actions"><button type="button" className="primary" onClick={() => setRequestOpen(true)}>Request a slot change</button></div>
      {requestOpen && <Modal variant="workspace" title="Request a slot change" onClose={() => setRequestOpen(false)}><div className="modal-body"><SlotChangeRequestForm key={revision} data={result.data} onSubmitted={() => { setHistoryRevision(value => value + 1); setRequestOpen(false); }} /></div></Modal>}
    </>}
    <MySlotChangeRequestsList key={historyRevision} refreshKey={revision} />
  </div>;
}
