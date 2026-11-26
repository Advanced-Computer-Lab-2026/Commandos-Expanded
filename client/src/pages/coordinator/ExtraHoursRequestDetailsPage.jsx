import PortalState from '../../components/layout/PortalState';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { fetchRequestDetails, decideExtraHoursRequest } from '../../api/extraHoursWorkflowApi';
import ExtraHoursDecisionModal from '../../components/coordinator/ExtraHoursDecisionModal';
import './extraHoursRequests.css';

export default function ExtraHoursRequestDetailsPage() {
  const { id } = useParams();
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let cancelled = false;
    fetchRequestDetails(id).then(request => { if (!cancelled) setResult({ id, request }); })
      .catch(error => { if (!cancelled) setResult({ id, error: error.response?.data?.message || 'Unable to load the request.' }); });
    return () => { cancelled = true; };
  }, [id, revision]);
  const current = result?.id === id ? result : null;
  return <div className="extra-hours-details-page">
    {notice && <p className="success-message" role="status">{notice}</p>}
    {!current ? <PortalState tone="loading" compact title="Loading request" /> : current.error ? <PortalState tone="error" title="The request could not be loaded" description={current.error} actionLabel="Try again" onAction={() => setRevision(value => value + 1)} />
      : <ExtraHoursDecisionModal key={id} initialTab={notice ? 'decision' : 'courses'} request={current.request} onDecide={async (requestId, decision) => {
        await decideExtraHoursRequest(requestId, decision);
        setNotice('Decision saved.');
        setResult(null);
        setRevision(value => value + 1);
      }} />}
  </div>;
}
