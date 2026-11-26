import StudentPageTabs, { StudentTabPanel } from '../../components/student/StudentPageTabs';
import { formatDateTime } from '../../utils/presentation';
import PageNumbers from '../../components/common/PageNumbers';
import PortalState from '../../components/layout/PortalState';
import { useEffect, useState } from 'react';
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
  return <div className="advising-content">
    <div className="page-heading"><div><h1>My graduation plan</h1>
      <p>View your accepted graduation plans and exit-exam decisions.</p></div>
      </div>
    <StudentPageTabs label="Graduation plan sections">
    <StudentTabPanel name="plan" label="Accepted Graduation Plan">
    <section aria-labelledby="accepted-plans-heading">
      <div className="page-heading"><h2 id="accepted-plans-heading">Accepted graduation plans</h2>
</div>
      {resource.loading && <PortalState tone="loading" compact title="Loading accepted graduation plans" />}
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
      {resource.data && resource.data.total > resource.data.limit && <PageNumbers page={resource.data.page} total={resource.data.total} limit={resource.data.limit} noun="plans" disabled={resource.loading} onPage={setPage} />}
    </section>
    </StudentTabPanel>
    <StudentTabPanel name="exams" label="My Exit Exam Requests"><ExitExamStatusCard /></StudentTabPanel>
    </StudentPageTabs>
  </div>;
}
