import StatusBadge from '../../components/layout/StatusBadge';
import RefreshButton from '../../components/layout/RefreshButton';
import PortalState from '../../components/layout/PortalState';

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { displayDate, useResource } from '../../components/admin/adminHooks';
import { getMySubmittedPlans } from '../../api/gradPlanGovernanceApi';
import ResubmitGraduationPlanModal from '../../components/advisor/ResubmitGraduationPlanModal';
import './graduationPlans.css';

const loadMySubmittedPlans = (_query, signal) => getMySubmittedPlans(signal);

function termCount(plan) {
  const count = plan.termsPlan?.length ?? 0;
  return `${count} ${count === 1 ? 'term' : 'terms'}`;
}


export default function AdvisorGraduationPlansPage() {
  const [editingPlan, setEditingPlan] = useState(null);
  const [notice, setNotice] = useState('');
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
      {notice && <p className="plan-decision-notice" role="status">{notice}</p>}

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
                      {plan.status === 'Private Draft' && plan.coordinatorDecision === 'Rejected' ? (
                        <button
                          type="button"
                          className="primary plan-review-button"
                          onClick={() => {
                            setNotice('');
                            setEditingPlan(plan);
                          }}
                        >
                          Edit &amp; resubmit
                        </button>
                      ) : <span aria-label="No action available">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editingPlan && (
        <ResubmitGraduationPlanModal
          plan={editingPlan}
          onClose={() => setEditingPlan(null)}
          onSuccess={() => {
            setNotice('Graduation plan corrections saved and submitted to the Coordinator.');
            plansResource.reload();
          }}
        />
      )}
    </div>
  );
}
