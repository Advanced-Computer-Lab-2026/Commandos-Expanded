import { RefreshCw } from 'lucide-react';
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

function statusClass(status) {
  return `badge ${status.toLowerCase().replaceAll(' ', '-')}`;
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
          <h1>My Graduation Plans</h1>
          <p>Review your submitted plans and private drafts.</p>
        </div>
        <Link className="secondary" to="/advisor/graduation-plans/drafts">Create or edit private drafts</Link>
        <button className="secondary" type="button" onClick={plansResource.reload} disabled={plansResource.loading}>
          <RefreshCw size={16} /> Refresh
        </button>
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
            <h2>My Graduation Plans</h2>
            <p>Only plans assigned to your advisor account are shown.</p>
          </div>
        </div>

        {plansResource.loading ? (
          <div className="resource-state" role="status">Loading graduation plans…</div>
        ) : plansResource.error ? (
          <div className="resource-state" role="alert">
            <p>{plansResource.error}</p>
            <button type="button" className="secondary" onClick={plansResource.reload}>Retry</button>
          </div>
        ) : plans.length === 0 ? (
          <div className="resource-state">No graduation plans found.</div>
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
                    <td><span className={statusClass(plan.status)}>{plan.status}</span></td>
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
