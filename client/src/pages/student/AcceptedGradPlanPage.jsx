import { formatDateTime } from '../../utils/presentation';
import PortalState from '../../components/layout/PortalState';
import RefreshButton from '../../components/layout/RefreshButton';
import { useEffect, useState } from 'react';
import { ReturnLink } from '../../components/layout/PageHeader';
import { useResource } from '../../components/admin/adminHooks';
import GradPlanTimeline from '../../components/student/GradPlanTimeline';
import ExitExamStatusCard from '../../components/student/ExitExamStatusCard';
import { getMyAcceptedGraduationPlans } from '../../api/graduationPlanApi';
import '../../components/advising/advising.css';

const loadPlans = (query, signal) => getMyAcceptedGraduationPlans(query.page, signal);
const dateLabel = formatDateTime;

export default function AcceptedGradPlanPage() {
  const [page, setPage] = useState(1);
  const resource = useResource(loadPlans, { page });
  const reload = resource.reload;
  useEffect(() => {
    const refresh = () => { if (!document.hidden) reload(); };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [reload]);
  return <div className="advising-content"><ReturnLink to="/student/dashboard">Return to overview</ReturnLink>
    <div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>My graduation plan</h1>
      <p>View your accepted graduation plans and exit-exam decisions.</p></div>
      </div>
    <section aria-labelledby="accepted-plans-heading">
      <div className="page-heading"><h2 id="accepted-plans-heading">Accepted graduation plans</h2>
        <RefreshButton label="Refresh accepted plans" disabled={resource.loading} onClick={reload} /></div>
      {resource.loading && <p role="status">Loading accepted graduation plans...</p>}
      {resource.error && <div role="alert"><p className="form-error">{resource.error}</p>
        <button type="button" className="secondary" onClick={reload}>Retry</button></div>}
      {resource.data?.plans.length === 0 && <PortalState title="Awaiting an accepted plan" description="Your advisor’s plan appears here after coordinator acceptance. No action is needed from you yet." />}
      {resource.data?.plans.map(plan => <article key={plan.id} className="data-card" style={{ padding: 24, marginBottom: 20 }}>
        <h3>Accepted graduation plan</h3>
        <p>Advisor: {plan.advisorName || 'Unavailable'} | Accepted: {dateLabel(plan.acceptedAt)}</p>
        {plan.coordinatorName && <p>Coordinator: {plan.coordinatorName}</p>}
        {plan.coordinatorNote && <div className="info-strip"><strong>Coordinator response</strong><p>{plan.coordinatorNote}</p></div>}
        <GradPlanTimeline termsPlan={plan.termsPlan} />
      </article>)}
      {resource.data && resource.data.total > resource.data.limit && <nav className="actions" aria-label="Accepted graduation-plan pages">
        <button type="button" className="secondary" disabled={resource.loading || page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span>Page {resource.data.page} of {Math.ceil(resource.data.total / resource.data.limit)}</span>
        <button type="button" className="secondary" disabled={resource.loading || page * resource.data.limit >= resource.data.total} onClick={() => setPage(value => value + 1)}>Next</button>
      </nav>}
    </section>
    <ExitExamStatusCard />
  </div>;
}
