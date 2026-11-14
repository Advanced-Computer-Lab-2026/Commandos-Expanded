import StatusBadge from '../../components/layout/StatusBadge';
import RefreshButton from '../../components/layout/RefreshButton';
import PortalState from '../../components/layout/PortalState';

import { Link } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { displayDate, useResource } from '../../components/admin/adminHooks';
import { getMySubmittedPlans } from '../../api/gradPlanGovernanceApi';
import './graduationPlans.css';

const loadMySubmittedPlans = (_query, signal) => getMySubmittedPlans(signal);

function termCount(plan) {
  const count = plan.termsPlan?.length ?? 0;
  return `${count} ${count === 1 ? 'term' : 'terms'}`;
}


export default function AdvisorGraduationPlansPage() {
  const plansResource = useResource(loadMySubmittedPlans);
  const plans = plansResource.data?.plans ?? [];
  const submittedCount = plans.filter((plan) => plan.status !== 'Private Draft').length;
  const draftCount = plans.filter((plan) => plan.status === 'Private Draft').length;

  return (
    <div className="graduation-plans-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC ADVISING</p>
          <h1>My graduation plans</h1>
          <p>Review your submitted plans and private drafts.</p>
        </div>
        <div className="portal-page-actions"><Link className="primary" to="/advisor/graduation-plans/drafts">Create or edit private drafts</Link>
          <RefreshButton label="Refresh" onClick={plansResource.reload} disabled={plansResource.loading} /></div>
      </div>

      <section className="graduation-summary" aria-label="My graduation plan summary">
        <article className="graduation-stat">
          <span>Total plans</span>
          <strong>{plans.length}</strong>
        </article>
        <article className="graduation-stat">
          <span>Submitted</span>
          <strong>{submittedCount}</strong>
        </article>
        <article className="graduation-stat">
          <span>Private drafts</span>
          <strong>{draftCount}</strong>
        </article>
      </section>

      <section className="data-card">
        <div className="graduation-card-heading">
          <div>
            <h2>Plan results</h2>
            <p>Only plans assigned to your advisor account are shown.</p>
          </div>
        </div>

        {plansResource.loading ? (
          <PortalState tone="loading" title="Loading graduation plans" />
        ) : plansResource.error ? (
          <PortalState tone="error" title="Could not load graduation plans" description={plansResource.error} actionLabel="Retry" onAction={plansResource.reload} />
        ) : plans.length === 0 ? (
          <PortalState title="No graduation plans" description="Create a private draft to start planning for an assigned student." />
        ) : (
          <div className="table-scroll">
            <table className="advisor-graduation-plans-table">
              <caption className="sr-only">Your submitted graduation plans and private drafts</caption>
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Plan status</th>
                  <th scope="col">Terms</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((plan) => (
                  <tr key={plan._id}>
                    <td>
                      {plan.student?.fullName ?? 'Unknown student'}
                      {plan.coordinatorDecision === 'Rejected' && plan.coordinatorNote && (
                        <div className="advisor-rejection-note">
                          <strong>Coordinator feedback</strong>
                          <p>{plan.coordinatorNote}</p>
                          {plan.reviewedBy?.fullName && <small>Reviewed by {plan.reviewedBy.fullName}</small>}
                        </div>
                      )}
                    </td>
                    <td><StatusBadge>{plan.status}</StatusBadge></td>
                    <td>{termCount(plan)}</td>
                    <td>{plan.submittedAt ? displayDate(plan.submittedAt) : 'Not submitted'}</td>
                    <td>
                      {plan.status === 'Private Draft' ? (
                        <Link
                          className="primary plan-review-button"
                          to={`/advisor/graduation-plans/drafts?draft=${encodeURIComponent(plan._id)}`}
                          aria-label={`Edit graduation plan for ${plan.student?.fullName ?? 'student'}`}
                        >
                          <Pencil size={14} aria-hidden="true" /> Edit plan
                        </Link>
                      ) : (
                        // The server only allows changes to private drafts; submitted and decided plans are read-only.
                        <button type="button" className="secondary plan-review-button" disabled
                          title={plan.status === 'Submitted' ? 'Awaiting the coordinator decision, so it cannot be edited.' : 'Decided plans cannot be edited.'}
                          aria-label={`Edit graduation plan for ${plan.student?.fullName ?? 'student'} (unavailable: ${plan.status})`}>
                          <Pencil size={14} aria-hidden="true" /> Edit plan
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
