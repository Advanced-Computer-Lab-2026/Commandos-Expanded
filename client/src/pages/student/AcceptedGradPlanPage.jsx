import StudentPageTabs, { StudentTabPanel } from '../../components/student/StudentPageTabs';
import { formatDateTime } from '../../utils/presentation';
import PageNumbers from '../../components/common/PageNumbers';
import PortalState from '../../components/layout/PortalState';
import { useEffect, useState } from 'react';
import { useResource } from '../../components/admin/adminHooks';
import ClickableTableRow from '../../components/common/ClickableTableRow';
import StatusBadge from '../../components/layout/StatusBadge';
import SubmittedPlanModal from '../../components/advisor/SubmittedPlanModal';
import ExitExamStatusCard from '../../components/student/ExitExamStatusCard';
import { getMyAcceptedGraduationPlans } from '../../api/graduationPlanApi';
import '../../components/advising/advising.css';

const loadPlans = (query, signal) => getMyAcceptedGraduationPlans(query.page, signal);
const dateLabel = formatDateTime;

export default function AcceptedGradPlanPage() {
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState(null);
  const resource = useResource(loadPlans, { page });
  const reload = resource.reload;
  useEffect(() => {
    const refresh = () => { if (!document.hidden) reload(); };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [reload]);
  return <div className="advising-content student-graduation-plans">
    <StudentPageTabs label="Graduation plan sections">
    <StudentTabPanel name="plan" label="Accepted Graduation Plan">
    <section aria-label="Accepted graduation plans">
      {resource.loading && <PortalState tone="loading" compact title="Loading accepted graduation plans" />}
      {resource.error && <div role="alert"><p className="form-error">{resource.error}</p>
        <button type="button" className="secondary" onClick={reload}>Retry</button></div>}
      {resource.data?.plans.length === 0 && <PortalState title="Awaiting an accepted plan" description="Your advisor’s plan appears here after coordinator acceptance. No action is needed from you yet." />}
      {!!resource.data?.plans.length && <div className="table-scroll"><table className="submitted-plans-table">
        <caption className="sr-only">Your accepted graduation plans and Coordinator responses</caption>
        <thead><tr><th scope="col">Advisor</th><th scope="col">Accepted</th><th scope="col">Status</th><th scope="col">Coordinator response</th></tr></thead>
        <tbody>{resource.data.plans.map(plan => <ClickableTableRow key={plan.id} label={`View accepted graduation plan from ${plan.advisorName || 'advisor'}`} onOpen={() => setViewing(plan)}>
          <td><strong>{plan.advisorName || 'Unavailable'}</strong><span className="cell-subtitle">Submitted: {dateLabel(plan.submittedAt)}</span></td>
          <td>{dateLabel(plan.acceptedAt)}</td>
          <td><StatusBadge>Accepted</StatusBadge></td>
          <td>{plan.coordinatorNote || 'No response note recorded.'}{plan.coordinatorName && <span className="cell-subtitle">{plan.coordinatorName}</span>}</td>
        </ClickableTableRow>)}</tbody>
      </table></div>}
      {resource.data && resource.data.total > resource.data.limit && <PageNumbers page={resource.data.page} total={resource.data.total} limit={resource.data.limit} noun="plans" disabled={resource.loading} onPage={setPage} />}
    </section>
    </StudentTabPanel>
    <StudentTabPanel name="exams" label="My Exit Exam Requests"><ExitExamStatusCard /></StudentTabPanel>
    </StudentPageTabs>
    {viewing && <SubmittedPlanModal plan={{ ...viewing, _id:viewing.id, status:'Accepted', reviewedAt:viewing.acceptedAt,
      reviewedBy:viewing.coordinatorName ? {fullName:viewing.coordinatorName} : null }} showResponse onClose={() => setViewing(null)} />}
  </div>;
}
