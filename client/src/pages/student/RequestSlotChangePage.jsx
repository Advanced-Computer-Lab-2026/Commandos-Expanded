import StudentPageTabs, { StudentTabPanel } from '../../components/student/StudentPageTabs';
import { formatDateTime } from '../../utils/presentation';
import { useEffect, useState } from 'react';
import SlotChangeRequestForm from '../../components/student/SlotChangeRequestForm';
import MySlotChangeRequestsList from '../../components/student/MySlotChangeRequestsList';
import { getSlotChangeContext } from '../../api/studentSlotChangeApi';
import '../../components/advising/advising.css';

// Register under the Advising Student protected routes as /student/request-slot-change.
export default function RequestSlotChangePage() {
  const [result, setResult] = useState({ data: null, loading: true, error: '' });
  const [revision, setRevision] = useState(0);
  const [historyRevision, setHistoryRevision] = useState(0);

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

  return <div className="advising-content advising-slot-request-page">
    <h1 className="sr-only">Slot change requests</h1>
    <StudentPageTabs label="Slot change sections" toolbarEnd={result.data?.term?.advisingDeadline && <p className="advising-slot-deadline">Advising deadline {'\u00b7'} {formatDateTime(result.data.term.advisingDeadline)} {'\u00b7'} Cairo</p>}>
      <StudentTabPanel name="request" label="Request">
    {result.loading && <div className="resource-state" role="status">Loading your assigned slots...</div>}
    {result.error && <div className="resource-state" role="alert"><p className="form-error">{result.error}</p>
      <button type="button" className="secondary" onClick={refresh}>Retry</button></div>}
    {result.data && <>
      <SlotChangeRequestForm key={revision} data={result.data} onSubmitted={() => setHistoryRevision(value => value + 1)} />
    </>}
      </StudentTabPanel>
      <StudentTabPanel name="history" label="My Slot Requests"><MySlotChangeRequestsList key={historyRevision} refreshKey={revision} /></StudentTabPanel>
    </StudentPageTabs>
  </div>;
}
