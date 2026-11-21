import { formatDateTime } from '../../utils/presentation';
import PageNumbers from '../../components/common/PageNumbers';
import PortalState from '../../components/layout/PortalState';
import { useEffect, useState } from 'react';
import { ReturnLink } from '../../components/layout/PageHeader';
import { useResource } from '../../components/admin/adminHooks';
import GradPlanTimeline from '../../components/student/GradPlanTimeline';
import ExitExamStatusCard from '../../components/student/ExitExamStatusCard';
import { getMyAcceptedGraduationPlans } from '../../api/graduationPlanApi';
import '../../components/advising/advising.css';
import StudentRecordSections from '../../components/coordinator/StudentRecordSections';
import TableDetailRow from '../../components/layout/TableDetailRow';
import Modal from '../../components/admin/Modal';

const loadPlans = (query, signal) => getMyAcceptedGraduationPlans(query.page, signal);
const dateLabel = formatDateTime;

export default function AcceptedGradPlanPage({ embedded = false }) {
  const [page, setPage] = useState(1);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const resource = useResource(loadPlans, { page });
  const reload = resource.reload;
  useEffect(() => {
    const refresh = () => { if (!document.hidden) reload(); };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [reload]);
  return <div className="advising-content student-record-page">{!embedded && <ReturnLink to="/student/dashboard">Return to overview</ReturnLink>}
    <div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>My graduation plan</h1>
      <p>View your accepted graduation plans and exit-exam decisions.</p></div>
      </div>
    <StudentRecordSections label="Graduation records" sections={[{ id: 'plans', label: 'Accepted plans', content: <section aria-labelledby="accepted-plans-heading" className="accepted-plans-list">
      <div className="page-heading"><h2 id="accepted-plans-heading">Accepted graduation plans</h2>
        </div>
      {resource.loading && <p role="status">Loading accepted graduation plans...</p>}
      {resource.error && <div role="alert"><p className="form-error">{resource.error}</p>
        <button type="button" className="secondary" onClick={reload}>Retry</button></div>}
      {resource.data?.plans.length === 0 && <PortalState title="Awaiting an accepted plan" description="Your advisor’s plan appears here after coordinator acceptance. No action is needed from you yet." />}
      {!!resource.data?.plans.length && <div className="table-scroll"><table><thead><tr><th>Advisor</th><th>Accepted (Cairo)</th><th>Coordinator</th><th>Response</th></tr></thead><tbody>{resource.data.plans.map(plan => <TableDetailRow key={plan.id} onOpen={() => setSelectedPlan(plan)}><td>{plan.advisorName || 'Unavailable'}</td><td>{dateLabel(plan.acceptedAt)}</td><td>{plan.coordinatorName || 'Not recorded'}</td><td>{plan.coordinatorNote || 'No response note'}</td></TableDetailRow>)}</tbody></table></div>}
      {resource.data && resource.data.total > resource.data.limit && <PageNumbers page={resource.data.page} total={resource.data.total} limit={resource.data.limit} noun="plans" disabled={resource.loading} onPage={setPage} />}
    </section> }, { id: 'exams', label: 'Exit-exam decisions', content: <ExitExamStatusCard /> }]} />
    {selectedPlan && <Modal variant="sheet" title="Accepted graduation plan" onClose={() => setSelectedPlan(null)}><div className="modal-body"><p>Advisor: {selectedPlan.advisorName || 'Unavailable'} · Accepted: {dateLabel(selectedPlan.acceptedAt)}</p>{selectedPlan.coordinatorNote && <p>{selectedPlan.coordinatorNote}</p>}<GradPlanTimeline termsPlan={selectedPlan.termsPlan} /></div></Modal>}
  </div>;
}
