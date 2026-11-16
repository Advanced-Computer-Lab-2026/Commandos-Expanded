import StatusBadge from '../../components/layout/StatusBadge';
import PortalState from '../../components/layout/PortalState';
import FilterToolbar from '../../components/layout/FilterToolbar';
import RefreshButton from '../../components/layout/RefreshButton';

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { displayDate, useResource } from '../../components/admin/adminHooks';
import { getSubmittedPlans } from '../../api/gradPlanGovernanceApi';
import GradPlanFilterPanel from '../../components/coordinator/GradPlanFilterPanel';
import GradPlanSearchBar from '../../components/coordinator/GradPlanSearchBar';
import PlanDecisionModal from '../../components/coordinator/PlanDecisionModal';
import '../advisor/graduationPlans.css';

const loadSubmittedPlans = (query, signal) => getSubmittedPlans(query, signal);

function termCount(plan) {
  const count = plan.termsPlan?.length ?? 0;
  return `${count} ${count === 1 ? 'term' : 'terms'}`;
}


export default function GradPlanReviewListPage() {
  const [filters, setFilters] = useState({});
  const [searchText, setSearchText] = useState('');
  const [decisionPlan, setDecisionPlan] = useState(null);
  const [notice, setNotice] = useState('');
  const plansResource = useResource(loadSubmittedPlans, filters);
  const plans = plansResource.data?.plans ?? [];
  const submittedCount = plans.filter((plan) => plan.status === 'Submitted').length;
  const acceptedCount = plans.filter((plan) => plan.status === 'Accepted').length;
  const rejectedCount = plans.filter((plan) => plan.status === 'Rejected').length;

  function applySearch(search) {
    setFilters((current) => {
      const nextFilters = { ...current };
      if (search) nextFilters.search = search;
      else delete nextFilters.search;
      return nextFilters;
    });
  }

  function applyFilters(nextFilters) {
    setFilters((current) => ({
      ...(current.search ? { search: current.search } : {}),
      ...nextFilters,
    }));
  }

  return (
    <div className="graduation-plans-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">COORDINATION</p>
          <h1>Submitted graduation plans</h1>
          <p>Review submitted plans and their current statuses.</p>
        </div>
        <div className="portal-page-actions"><Link className="secondary" to="/coordinator/exit-exams">Review exit-exam requests</Link>
          <RefreshButton label="Refresh" onClick={plansResource.reload} disabled={plansResource.loading} /></div>
      </div>

      <FilterToolbar filterCount={Object.keys(filters).filter(key => key !== 'search').length}
        search={<GradPlanSearchBar
          searchText={searchText}
          onChange={setSearchText}
          onSearch={applySearch}
          onClear={() => applySearch('')}
          loading={plansResource.loading}
        />}>
        <GradPlanFilterPanel
          filters={filters}
          onApply={applyFilters}
          onClear={() => {
            setSearchText('');
            setFilters({});
          }}
          loading={plansResource.loading}
        />
      </FilterToolbar>
      {notice && <p className="plan-decision-notice" role="status">{notice}</p>}

      <section className="graduation-summary" aria-label="Submitted graduation plan summary">
        <article className="graduation-stat">
          <span>Total plans</span>
          <strong>{plans.length}</strong>
        </article>
        <article className="graduation-stat">
          <span>Submitted</span>
          <strong>{submittedCount}</strong>
        </article>
        <article className="graduation-stat">
          <span>Accepted</span>
          <strong>{acceptedCount}</strong>
        </article>
        <article className="graduation-stat">
          <span>Rejected</span>
          <strong>{rejectedCount}</strong>
        </article>
      </section>

      <section id="graduation-plan-results" className="data-card">
        <div className="graduation-card-heading">
          <div>
            <h2>Plan results</h2>
            <p>Private advisor drafts are not visible in this list.</p>
          </div>
        </div>

        {plansResource.loading ? (
          <PortalState tone="loading" title="Loading submitted plans" />
        ) : plansResource.error ? (
          <PortalState tone="error" title="Could not load submitted plans" description={plansResource.error} actionLabel="Retry" onAction={plansResource.reload} />
        ) : plans.length === 0 ? (
          <PortalState tone={Object.keys(filters).length ? 'filtered' : 'empty'}
            title={Object.keys(filters).length ? 'No matching graduation plans' : 'No submitted plans'}
            description={Object.keys(filters).length ? 'Try a different search or clear the filters.' : 'Plans will appear here when an advisor submits them for review.'}
            actionLabel={Object.keys(filters).length ? 'Clear filters' : undefined}
            onAction={Object.keys(filters).length ? () => { setSearchText(''); setFilters({}); } : undefined} />
        ) : (
          <div className="table-scroll">
            <table className="graduation-plans-table">
              <caption className="sr-only">Submitted graduation plans and their statuses</caption>
              <colgroup>
                <col className="graduation-student-name-column" />
                <col className="graduation-student-id-column" />
                <col className="graduation-advisor-name-column" />
                <col className="graduation-advisor-email-column" />
                <col className="graduation-status-column" />
                <col className="graduation-terms-column" />
                <col className="graduation-submitted-column" />
                <col className="graduation-action-column" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Student Name</th>
                  <th scope="col">Student ID</th>
                  <th scope="col">Advisor Name</th>
                  <th scope="col">Advisor GUC Email</th>
                  <th scope="col">Status</th>
                  <th scope="col">Terms</th>
                  <th scope="col">Submitted Date</th>
                  <th scope="col">Decision</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((plan) => (
                  <tr key={plan._id}>
                    <td>{plan.student?.fullName ?? 'Unknown student'}</td>
                    <td>{plan.student?.studentId ?? '—'}</td>
                    <td>{plan.advisor?.fullName ?? 'Unknown advisor'}</td>
                    <td>{plan.advisor?.email ?? '—'}</td>
                    <td><StatusBadge>{plan.status}</StatusBadge></td>
                    <td>{termCount(plan)}</td>
                    <td>{plan.submittedAt ? displayDate(plan.submittedAt) : 'Not submitted'}</td>
                    <td>
                      {plan.status === 'Submitted' ? (
                        <button
                          className="text-button portal-row-action"
                          type="button"
                          onClick={() => {
                            setNotice('');
                            setDecisionPlan(plan);
                          }}
                        >
                          Review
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
      {decisionPlan && (
        <PlanDecisionModal
          plan={decisionPlan}
          onClose={() => setDecisionPlan(null)}
          onSuccess={(updatedPlan) => {
            setNotice(
              updatedPlan.status === 'Accepted'
                ? 'Graduation plan accepted successfully.'
                : 'Graduation plan rejected and returned to the Advisor as a private draft.',
            );
            plansResource.reload();
          }}
        />
      )}
    </div>
  );
}
