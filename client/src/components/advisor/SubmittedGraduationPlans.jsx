import { useState } from 'react';
import SubmittedPlanModal from './SubmittedPlanModal';
import StatusBadge from '../layout/StatusBadge';
import PortalState from '../layout/PortalState';
import { formatDateTime } from '../../utils/presentation';

export default function SubmittedGraduationPlans({ resource, hideHeading = false }) {
  const [viewing, setViewing] = useState(null);
  const plans = resource.data?.plans || [];
  return <section className="submitted-plans-section" aria-labelledby={hideHeading ? undefined : "submitted-graduation-plans-heading"} aria-label={hideHeading ? "Submitted graduation plans" : undefined}>
    {!hideHeading && <div className="portal-section-heading">
      <div><h2 id="submitted-graduation-plans-heading">My submitted plans</h2><p>Track Coordinator decisions and review the plans you submitted.</p></div>

    </div>}
    {resource.loading ? <PortalState tone="loading" title="Loading submitted plans" />
      : resource.error ? <PortalState tone="error" title="Submitted plans could not be loaded" description={resource.error} actionLabel="Try again" onAction={resource.reload} />
        : !plans.length ? <PortalState title="No submitted plans yet" description="Plans appear here after you submit a private draft to the Coordinator." />
          : <div className="table-scroll"><table className="submitted-plans-table">
            <caption className="sr-only">Your submitted graduation plans and Coordinator decisions</caption>
            <thead><tr><th scope="col">Student</th><th scope="col">Submitted</th><th scope="col">Status</th><th scope="col">Coordinator feedback</th><th scope="col">Plan</th></tr></thead>
            <tbody>{plans.map(plan => <tr key={plan._id}>
              <td><strong>{plan.student?.fullName || 'Student unavailable'}</strong><span className="cell-subtitle">{plan.student?.studentId || 'ID not recorded'}</span></td>
              <td>{formatDateTime(plan.submittedAt)}</td>
              <td><StatusBadge>{plan.status === 'Private Draft' && plan.coordinatorDecision === 'Rejected' ? 'Rejected' : plan.status}</StatusBadge>
                {plan.status === 'Private Draft' && <span className="cell-subtitle">Returned to private drafts for correction</span>}
              </td>
              <td>{plan.coordinatorNote || (plan.status === 'Submitted' ? 'Awaiting Coordinator review' : 'No note provided')}
                {plan.reviewedAt && <span className="cell-subtitle">Reviewed {formatDateTime(plan.reviewedAt)}</span>}
              </td>
              <td><button type="button" className="secondary" aria-label={`View plan for ${plan.student?.fullName || 'student'}`} onClick={() => setViewing(plan)}>View Plan</button></td>
            </tr>)}</tbody>
          </table></div>}
    {viewing && <SubmittedPlanModal plan={viewing} onClose={() => setViewing(null)} />}
  </section>;
}
